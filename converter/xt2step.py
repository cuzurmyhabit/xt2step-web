"""Convert a Parasolid text transmit file (.x_t) to STEP using Open CASCADE (OCP).

usage:  python xt2step.py input.x_t [output.step]

Geometry is rebuilt exactly where Parasolid and STEP share a definition
(planes, cylinders, cones, spheres, tori, B-splines, lines, circles, ellipses,
surfaces of revolution / linear extrusion).  Procedural Parasolid curves
(intersection curves, SP-curves) are approximated by B-splines that are
refined until they lie on both defining surfaces within a small tolerance.
"""

from __future__ import annotations

import math
import sys
import unicodedata
from collections import Counter

from OCP.Bnd import Bnd_Box
from OCP.BRep import BRep_Builder, BRep_Tool
from OCP.BRepAdaptor import BRepAdaptor_Curve
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepBuilderAPI import BRepBuilderAPI_Transform
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.BRepGProp import BRepGProp
from OCP.Geom import (Geom_BSplineCurve, Geom_BSplineSurface, Geom_Circle, Geom_ConicalSurface,
                      Geom_CylindricalSurface, Geom_Ellipse, Geom_Line, Geom_OffsetSurface,
                      Geom_Plane, Geom_RectangularTrimmedSurface, Geom_SphericalSurface,
                      Geom_SurfaceOfLinearExtrusion, Geom_SurfaceOfRevolution,
                      Geom_ToroidalSurface, Geom_TrimmedCurve)
from OCP.Geom2d import Geom2d_Line
from OCP.GeomAbs import GeomAbs_C1
from OCP.GeomAPI import GeomAPI_Interpolate, GeomAPI_ProjectPointOnCurve, GeomAPI_ProjectPointOnSurf
from OCP.GeomConvert import GeomConvert, GeomConvert_ApproxCurve, GeomConvert_ApproxSurface
from OCP.GeomLProp import GeomLProp_SLProps
from OCP.GProp import GProp_GProps
from OCP.gp import gp_Ax1, gp_Ax2, gp_Ax3, gp_Dir, gp_Dir2d, gp_Pnt, gp_Pnt2d, gp_Trsf, gp_Vec, gp_GTrsf, gp_Mat, gp_XYZ
from OCP.Interface import Interface_Static
from OCP.ShapeAnalysis import ShapeAnalysis_Curve, ShapeAnalysis_Surface
from OCP.ShapeFix import ShapeFix_Shape
from OCP.Standard import Standard_Failure
from OCP.STEPControl import STEPControl_AsIs, STEPControl_Writer
from OCP.collections import (Array1_gp_Pnt as TColgp_Array1OfPnt, Array2_gp_Pnt as TColgp_Array2OfPnt,
                             HArray1_gp_Pnt as TColgp_HArray1OfPnt, HArray1_double as TColStd_HArray1OfReal, Array1_int as TColStd_Array1OfInteger,
                             Array1_double as TColStd_Array1OfReal, Array2_double as TColStd_Array2OfReal,
                             Array1_gp_Pnt2d as TColgp_Array1OfPnt2d)
from OCP.TopAbs import TopAbs_FORWARD, TopAbs_REVERSED, TopAbs_SOLID, TopAbs_VERTEX
from OCP.TopExp import TopExp_Explorer
from OCP.TopoDS import (TopoDS, TopoDS_Compound, TopoDS_Edge, TopoDS_Face, TopoDS_Iterator,
                        TopoDS_Shell, TopoDS_Solid, TopoDS_Vertex, TopoDS_Wire)
from OCP.IFSelect import IFSelect_RetDone

from xt_parser import XTError, XTFile

S = 1000.0  # Parasolid works in metres; build the model in millimetres


# ---------------------------------------------------------------- helpers
def pnt(v):
    return gp_Pnt(v[0] * S, v[1] * S, v[2] * S)


def dirn(v):
    return gp_Dir(v[0], v[1], v[2])


def vsub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def vdot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def vcross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def vadd(*vs):
    return tuple(sum(c) for c in zip(*vs))


def vmul(a, k):
    return (a[0] * k, a[1] * k, a[2] * k)


def vlen(a):
    return math.sqrt(vdot(a, a))


def gp2t(p):
    return (p.X(), p.Y(), p.Z())


class ConversionError(Exception):
    pass


def nearest_on_curve(curve, p, radius=None):
    """(nearest point, its parameter, distance).  With a radius: the foot of a perpendicular whose
    length is closest to it, which need not be the shortest where the curve bends sharply."""
    pr = GeomAPI_ProjectPointOnCurve(p, curve)
    if radius is not None and pr.NbPoints():
        i = min(range(1, pr.NbPoints() + 1), key=lambda k: abs(pr.Distance(k) - radius))
        if abs(pr.Distance(i) - radius) < 0.2 * radius:
            return pr.Point(i), pr.Parameter(i), pr.Distance(i)
    best = (pr.NearestPoint(), pr.LowerDistanceParameter(), pr.LowerDistance()) if pr.NbPoints() else None
    for t in (curve.FirstParameter(), curve.LastParameter()):
        if abs(t) < 1e50:
            q = curve.Value(t)
            if best is None or q.Distance(p) < best[2]:
                best = (q, t, q.Distance(p))
    return best


# ---------------------------------------------------------------- converter
class Converter:
    def __init__(self, xt: XTFile, log=print):
        self.xt = xt
        self.N = xt.nodes
        self.log = log
        self.surf_cache = {}
        self.curve_cache = {}
        self.vertex_cache = {}
        self.edge_cache = {}
        self.stats = Counter()
        self.max_isect_dev = 0.0
        self._sphere_cuts = None
        self.face_shapes = {}  # body index -> list of (face node index, TopoDS_Face)

    def node(self, i):
        return self.N.get(i) if i else None

    # ------------------------------------------------------------ NURBS
    def _nurbs_knots(self, knots_node, mult_node, count):
        # the arrays may be longer than the number of knots; the rest is unset
        k = knots_node.knots[:count]
        m = mult_node.mult[:count]
        ka = TColStd_Array1OfReal(1, len(k))
        ma = TColStd_Array1OfInteger(1, len(m))
        for i, (kv, mv) in enumerate(zip(k, m), 1):
            ka.SetValue(i, kv)
            ma.SetValue(i, mv)
        return ka, ma

    def bcurve3d(self, bc):
        nc = self.node(bc.nurbs)
        verts = self.node(nc.bspline_vertices).vertices
        dim = nc.vertex_dim
        n = nc.n_vertices
        rational = nc.rational
        if dim not in (3, 4):
            raise ConversionError(f"3D B-curve with vertex_dim {dim}")
        poles = TColgp_Array1OfPnt(1, n)
        weights = TColStd_Array1OfReal(1, n)
        for i in range(n):
            c = verts[i * dim:(i + 1) * dim]
            if rational:
                w = c[3]
                poles.SetValue(i + 1, gp_Pnt(c[0] / w * S, c[1] / w * S, c[2] / w * S))
                weights.SetValue(i + 1, w)
            else:
                poles.SetValue(i + 1, gp_Pnt(c[0] * S, c[1] * S, c[2] * S))
                weights.SetValue(i + 1, 1.0)
        ka, ma = self._nurbs_knots(self.node(nc.knots), self.node(nc.knot_mult), nc.n_knots)
        if rational:
            g = Geom_BSplineCurve(poles, weights, ka, ma, nc.degree, False)
        else:
            g = Geom_BSplineCurve(poles, ka, ma, nc.degree, False)
        if nc.periodic:  # stored with knots running past both ends of the period
            g.Segment(g.FirstParameter(), g.LastParameter())
            g.SetPeriodic()
        return g

    def bcurve2d_eval(self, bc):
        """Return a function t -> (u, v) for a 2D B-curve (used by SP-curves), and its range."""
        from OCP.Geom2d import Geom2d_BSplineCurve
        from OCP.gp import gp_Pnt2d
        nc = self.node(bc.nurbs)
        verts = self.node(nc.bspline_vertices).vertices
        dim = nc.vertex_dim
        n = nc.n_vertices
        poles = TColgp_Array1OfPnt2d(1, n)
        weights = TColStd_Array1OfReal(1, n)
        for i in range(n):
            c = verts[i * dim:(i + 1) * dim]
            if nc.rational:
                w = c[2]
                poles.SetValue(i + 1, gp_Pnt2d(c[0] / w, c[1] / w))
                weights.SetValue(i + 1, w)
            else:
                poles.SetValue(i + 1, gp_Pnt2d(c[0], c[1]))
                weights.SetValue(i + 1, 1.0)
        ka, ma = self._nurbs_knots(self.node(nc.knots), self.node(nc.knot_mult), nc.n_knots)
        if nc.rational:
            c2 = Geom2d_BSplineCurve(poles, weights, ka, ma, nc.degree, False)
        else:
            c2 = Geom2d_BSplineCurve(poles, ka, ma, nc.degree, False)
        return c2

    def bsurface(self, bs):
        ns = self.node(bs.nurbs)
        verts = self.node(ns.bspline_vertices).vertices
        dim = ns.vertex_dim
        nu, nv = ns.n_u_vertices, ns.n_v_vertices
        poles = TColgp_Array2OfPnt(1, nu, 1, nv)
        weights = TColStd_Array2OfReal(1, nu, 1, nv)
        for i in range(nu):
            for j in range(nv):
                k = (i * nv + j) * dim  # v varies fastest
                c = verts[k:k + dim]
                w = c[3] if ns.rational else 1.0
                poles.SetValue(i + 1, j + 1, gp_Pnt(c[0] / w * S, c[1] / w * S, c[2] / w * S))
                weights.SetValue(i + 1, j + 1, w)
        uk, um = self._nurbs_knots(self.node(ns.u_knots), self.node(ns.u_knot_mult), ns.n_u_knots)
        vk, vm = self._nurbs_knots(self.node(ns.v_knots), self.node(ns.v_knot_mult), ns.n_v_knots)
        if ns.rational:
            g = Geom_BSplineSurface(poles, weights, uk, vk, um, vm, ns.u_degree, ns.v_degree, False, False)
        else:
            g = Geom_BSplineSurface(poles, uk, vk, um, vm, ns.u_degree, ns.v_degree, False, False)
        if ns.u_periodic or ns.v_periodic:
            g.Segment(*g.Bounds())
            if ns.u_periodic:
                g.SetUPeriodic()
            if ns.v_periodic:
                g.SetVPeriodic()
        return g

    # ------------------------------------------------------------ surfaces
    def surface(self, idx):
        """Return (Geom_Surface, uvmap) where uvmap maps Parasolid (u,v) -> OCC (U,V)."""
        if idx in self.surf_cache:
            return self.surf_cache[idx]
        s = self.node(idx)
        t = s.tname
        ident = lambda u, v: (u, v)
        if t == "PLANE":
            g = Geom_Plane(gp_Ax3(pnt(s.pvec), dirn(s.normal), dirn(s.x_axis)))
            uvmap = lambda u, v: (u * S, v * S)
        elif t == "CYLINDER":
            g = Geom_CylindricalSurface(gp_Ax3(pnt(s.pvec), dirn(s.axis), dirn(s.x_axis)), s.radius * S)
            uvmap = lambda u, v: (u, v * S)
        elif t == "CONE":
            # actual Parasolid data: R(u,v) = P + v A + (X cos u + Y sin u)(r + v tan a)
            # (the 2006 manual prints "- v A", which does not match real files)
            a = math.atan2(s.sin_half_angle, s.cos_half_angle)
            g = Geom_ConicalSurface(gp_Ax3(pnt(s.pvec), dirn(s.axis), dirn(s.x_axis)), a, s.radius * S)
            ca = s.cos_half_angle
            uvmap = lambda u, v: (u, v * S / ca)
        elif t == "SPHERE":
            axis = self._sphere_axis(s)
            if axis is None:
                g = Geom_SphericalSurface(gp_Ax3(pnt(s.centre), dirn(s.axis), dirn(s.x_axis)), s.radius * S)
                uvmap = ident
            else:
                g = Geom_SphericalSurface(gp_Ax3(gp_Ax2(pnt(s.centre), dirn(axis))), s.radius * S)
                uvmap = None
                self.surf_cache[("match", idx)] = True  # both normals point outwards
        elif t == "TORUS":
            inner = self._on_inner_torus(s)
            g = self._torus(s.centre, s.axis, s.x_axis, -s.major_radius if inner else s.major_radius,
                            s.minor_radius)
            uvmap = ident
            if inner:  # there the radius in the file's formula is negative, which turns its normal
                uvmap = None
                self.surf_cache[("match", idx)] = False
            elif not isinstance(g, Geom_ToroidalSurface):  # the profile has its own parameter
                R, r, x, ax = s.major_radius, s.minor_radius, s.x_axis, s.axis

                def uvmap(u, v, prof=g.BasisCurve(), c=s.centre):
                    q = vadd(c, vmul(x, R + r * math.cos(v)), vmul(ax, r * math.sin(v)))
                    return u, nearest_on_curve(prof, pnt(q))[1]
        elif t == "B_SURFACE":
            g = self.bsurface(s)
            uvmap = ident
        elif t == "SPUN_SURF":
            g, uvmap = self._spun_analytic(s)
            if g is None:
                prof = self.curve(s.profile)
                g = Geom_SurfaceOfRevolution(prof, gp_Ax1(pnt(s.base), dirn(s.axis)))
                uvmap = lambda u, v: (v, u)
        elif t == "SWEPT_SURF":
            sec = self.curve(s.section)
            g = Geom_SurfaceOfLinearExtrusion(sec, dirn(s.sweep))
            uvmap = lambda u, v: (u, v * S)
        elif t == "OFFSET_SURF":
            base, uvmap = self.surface(s.surface)
            along = 1.0 if self.natural_normal_match(s.surface) == (s.sense == "+") else -1.0
            g = self._offset_surface(s, base, along * s.offset * S)
        elif t == "BLENDED_EDGE":
            g = self.blend_surface(s)
            uvmap = None  # nothing in the file refers to its parameters
        else:
            raise ConversionError(f"surface type {t} not supported")
        self.surf_cache[idx] = (g, uvmap)
        self.stats["surf:" + t] += 1
        return g, uvmap

    def _sphere_axis(self, s):
        """Another axis for a sphere that is cut by a whole circle, so that the circle does not run
        through the poles.  None keeps the axis of the file."""
        if self._sphere_cuts is None:
            self._sphere_cuts = {}
            for n in self.N.values():
                if n.tname == "SP_CURVE":
                    self._sphere_cuts[n.surface] = None  # its parameters are in use
            for f in self.N.values():
                if f.tname != "FACE" or self.node(f.surface).tname != "SPHERE":
                    continue
                lp = self.node(f.loop)
                while lp is not None:
                    fin = self.node(lp.fin)
                    c = self.node(self.node(fin.edge).curve) if fin.edge and fin.forward == fin.index else None
                    if c is not None and c.tname == "CIRCLE":
                        self._sphere_cuts.setdefault(f.surface, c.normal)
                    lp = self.node(lp.next)
        axis = self._sphere_cuts.get(s.index)
        return None if axis is None or abs(vdot(axis, s.axis)) > 1 - 1e-12 else axis

    def _on_inner_torus(self, s):
        """A torus with major < minor crosses its axis and has an outer (apple) and an inner (lemon)
        part.  True when the faces on it are bounded by curves that lie on the inner one."""
        R, r = s.major_radius, s.minor_radius
        if not 0 < R < r - 1e-10:
            return False
        worst = {1: 0.0, -1: 0.0}
        for q in self._face_points(s.index):
            d = vsub(vmul(gp2t(q), 1 / S), s.centre)
            h = vdot(d, s.axis)
            rho = vlen(vsub(d, vmul(s.axis, h)))
            for k in worst:
                worst[k] = max(worst[k], abs(math.hypot(rho - k * R, h) - r))
        if min(worst.values()) > 1e-5:
            raise ConversionError(f"faces on {s} use both of its parts")
        return worst[-1] < worst[1]

    @staticmethod
    def _torus(centre, axis, x_axis, major, minor):
        """A torus.  One that crosses its own axis (apple, or lemon with a negative major radius)
        keeps only the part on the positive side of the axis, as Parasolid does."""
        if major > minor - 1e-10:  # just touching the axis: open it by far less than the tolerance
            major = max(major, minor + 1e-10)
            return Geom_ToroidalSurface(gp_Ax3(pnt(centre), dirn(axis), dirn(x_axis)), major * S, minor * S)
        if major <= -minor:
            raise ConversionError("torus with no real points")
        arc = Geom_Circle(gp_Ax2(pnt(vadd(centre, vmul(x_axis, major))), dirn(vcross(x_axis, axis)),
                                 dirn(x_axis)), minor * S)
        end = math.acos(max(-1.0, min(1.0, -major / minor)))
        # a B-spline, because STEP readers forget where a plain circle was trimmed
        arc = GeomConvert.CurveToBSplineCurve_s(Geom_TrimmedCurve(arc, -end, end))
        return Geom_SurfaceOfRevolution(arc, gp_Ax1(pnt(centre), dirn(axis)))

    def _face_points(self, sidx):
        """Points on the boundary of the faces that lie on a surface (mm)."""
        pts = []
        for face in self.N.values():
            if face.tname != "FACE" or face.surface != sidx:
                continue
            lp = self.node(face.loop)
            while lp is not None:
                f = start = self.node(lp.fin)
                while f is not None:
                    if f.vertex:
                        pts.append(pnt(self.node(self.node(f.vertex).point).pvec))
                    c = self.node(self.node(f.edge).curve) if f.edge else None
                    if c is not None and c.tname == "INTERSECTION":
                        pts += [pnt(h) for h in self.node(c.chart).hvec]
                    elif c is not None and c.tname == "CIRCLE" and not f.vertex:
                        pts.append(pnt(vadd(c.centre, vmul(c.x_axis, c.radius))))
                    f = self.node(f.forward)
                    if f.index == start.index:
                        break
                lp = self.node(lp.next)
        return pts

    def _offset_surface(self, s, base, distance):
        """An offset surface as a B-spline with the same parameters.  STEP has offset surfaces too,
        but files that use them came back damaged when read again."""
        try:
            exact = Geom_OffsetSurface(base, distance)
        except Standard_Failure:
            raise ConversionError("offset of a surface with a crease is not supported")
        # offsetting an extrusion or a revolution offsets its profile, which keeps it exact around
        # the axis and free of a seam
        spun = isinstance(base, Geom_SurfaceOfRevolution)
        if spun or isinstance(base, Geom_SurfaceOfLinearExtrusion):
            ap = GeomConvert_ApproxCurve(exact.UIso(0.0) if spun else exact.VIso(0.0), 1e-5, GeomAbs_C1, 500, 8)
            if not ap.HasResult() or ap.MaxError() > 1e-3:
                raise ConversionError("offset profile could not be approximated")
            self.max_isect_dev = max(self.max_isect_dev, ap.MaxError())
            if spun:
                return Geom_SurfaceOfRevolution(ap.Curve(), base.Axis())
            return Geom_SurfaceOfLinearExtrusion(ap.Curve(), base.Direction())
        u0, u1, v0, v1 = exact.Bounds()
        if max(map(abs, (u0, u1, v0, v1))) > 1e50:
            pr = self._projector(exact)
            uv = []
            for q in self._face_points(s.index):
                pr.Perform(q)
                if pr.NbPoints():
                    uv.append(pr.LowerDistanceParameters())
            if not uv:
                raise ConversionError("offset of an unbounded surface")

            def limit(lo, hi, vals):
                if max(abs(lo), abs(hi)) < 1e50:
                    return lo, hi
                m = 0.05 * (max(vals) - min(vals)) + 1e-2
                return min(vals) - m, max(vals) + m
            u0, u1 = limit(u0, u1, [a for a, _ in uv])
            v0, v1 = limit(v0, v1, [b for _, b in uv])
        ap = GeomConvert_ApproxSurface(Geom_RectangularTrimmedSurface(exact, u0, u1, v0, v1), 1e-4,
                                       GeomAbs_C1, GeomAbs_C1, 8, 8, 200, 0)
        if not ap.HasResult() or ap.MaxError() > 1e-3:
            raise ConversionError("offset surface could not be approximated")
        self.max_isect_dev = max(self.max_isect_dev, ap.MaxError())
        return ap.Surface()

    # ------------------------------------------------------------ rolling-ball blends
    def _blend_spine(self, b):
        """(spine curve, projector onto it, radius in mm) of a constant-radius blend."""
        key = ("spine", b.index)
        if key not in self.surf_cache:
            r0, r1 = (abs(x) * S for x in b.range)
            if abs(r0 - r1) > 1e-7:
                raise ConversionError("blend with a varying radius is not supported")
            self.surf_cache[key] = (self.curve(b.spine), r0)
        return self.surf_cache[key]

    def _blend_contact(self, b, side, centre):
        """Where the ball of blend b with the given centre touches its surface number `side`."""
        s = self.node(b.surface[side])
        radius = self._blend_spine(b)[1]
        slack = max(1e-3, 0.03 * radius)
        if s.tname == "BLENDED_EDGE" and max(abs(x) for x in s.range) < 1e-12:
            q = nearest_on_curve(self.curve(s.spine), centre)[0]  # cliff edge: the ball rolls on an edge
        elif s.tname == "BLENDED_EDGE":  # ball against a tube: the contact is on the line of centres
            q, _, past = self._blend_foot(s, centre)
            q = gp_Pnt(*q)
            if past:
                slack = 0.2 * radius  # only the arc's end angle depends on this
        else:
            pr = self._projector_of(s.index)
            pr.Perform(centre)
            if pr.NbPoints() == 0:
                raise ConversionError(f"no contact between {b} and {s}")
            q = pr.NearestPoint()
            if abs(q.Distance(centre) - radius) > max(1e-3, 1e-3 * radius):
                # past the border of the surface: go on along its normal there
                n = GeomLProp_SLProps(self.surface(s.index)[0], *pr.LowerDistanceParameters(), 1, 1e-9)
                if n.IsNormalDefined() and q.Distance(centre) < 1.3 * radius:
                    n, c = gp2t(n.Normal()), gp2t(centre)
                    side = 1.0 if vdot(n, vsub(gp2t(q), c)) > 0 else -1.0
                    q = gp_Pnt(*vadd(c, vmul(n, side * radius)))
        d = q.Distance(centre)
        if abs(d - radius) > slack:
            raise ConversionError(f"{b}: ball is {d:.6f} mm from {s}, radius {radius:.6f} mm")
        c = gp2t(centre)
        return gp_Pnt(*vadd(c, vmul(vsub(gp2t(q), c), radius / d)))

    def _blend_params(self, b, spine):
        """Parameter range of the spine that the blend face needs: all of it for a bounded spine,
        otherwise the part next to the face."""
        a, z = spine.FirstParameter(), spine.LastParameter()
        if not spine.IsPeriodic() and max(abs(a), abs(z)) < 1e50:
            return a, z
        pts = self._face_points(b.index)
        ts = sorted(nearest_on_curve(spine, p)[1] for p in pts)
        if not ts:
            if spine.IsPeriodic():
                return a, z
            raise ConversionError(f"{b}: unbounded spine")
        if not spine.IsPeriodic():
            m = 0.05 * (ts[-1] - ts[0]) + 1e-3
            return ts[0] - m, ts[-1] + m
        per = spine.Period()
        gaps = [(t2 - t1, t2) for t1, t2 in zip(ts, ts[1:] + [ts[0] + per])]
        gap, begin = max(gaps)
        if gap < 0.25 * per:
            return a, z
        m = 0.05 * (per - gap)
        return begin - m, begin + per - gap + m

    def _blend_frame(self, b, spine, t, inward=0.0):
        """Centre, spine tangent, unit vectors towards contact 0 and square to it, opening angle.
        Where the blend runs out to nothing the arc has no direction of its own; then it is taken
        from the neighbouring parameter t + inward."""
        c, d = gp_Pnt(), gp_Vec()
        spine.D1(t, c, d)
        T = gp2t(d)
        T = vmul(T, 1.0 / vlen(T))
        ct = gp2t(c)
        x, y = (vsub(gp2t(self._blend_contact(b, k, c)), ct) for k in (0, 1))
        x, y = (vsub(w, vmul(T, vdot(w, T))) for w in (x, y))
        x, y = (vmul(w, 1.0 / vlen(w)) for w in (x, y))
        ang = math.atan2(vlen(vcross(x, y)), vdot(x, y))
        e = vsub(y, vmul(x, vdot(x, y)))
        if vlen(e) < 1e-4 and inward:
            e = self._blend_frame(b, spine, t + inward)[3]
            e = vsub(e, vmul(x, vdot(x, e)))
        if vlen(e) < 1e-9:
            raise ConversionError(f"{b}: opening angle is 0 or 180 degrees")
        return ct, T, x, vmul(e, 1.0 / vlen(e)), ang

    def blend_surface(self, b):
        """The rolling-ball surface of constant radius: arcs square to the spine from one contact
        to the other.  A straight or circular spine gives an exact cylinder or torus."""
        if b.blend_type not in "RE":
            raise ConversionError(f"blend type {b.blend_type} not supported")
        spine, radius = self._blend_spine(b)
        if radius < 1e-9:
            raise ConversionError("zero-radius blend")
        sp = self.node(b.spine)
        a, z = self._blend_params(b, spine)
        ct, T, x, y, _ = self._blend_frame(b, spine, (a + z) / 2)
        g = None
        if sp.tname == "LINE":
            g = Geom_CylindricalSurface(gp_Ax3(gp_Pnt(*ct), gp_Dir(*T), gp_Dir(*x)), radius)
        elif sp.tname == "CIRCLE":
            g = self._torus(sp.centre, sp.normal, sp.x_axis, sp.radius, radius / S)
        else:
            g = self._blend_skin(b, spine, radius, a, z)
        # Parasolid: u along the spine, v from contact 0 to contact 1
        mid = gp_Pnt(*vadd(ct, vmul(vadd(x, vmul(y, 0.2)), radius / math.hypot(1, 0.2))))
        pr = self._projector(g)
        pr.Perform(mid)
        if pr.NbPoints() == 0:
            raise ConversionError(f"{b}: surface does not pass through its arc")
        n = GeomLProp_SLProps(g, *pr.LowerDistanceParameters(), 1, 1e-9)
        out = vadd(x, vmul(y, 0.2))
        ps = vcross(T, vsub(y, vmul(x, 0.2)))  # dR/du x dR/dv
        assert abs(vdot(ps, out)) > 1e-9
        self.surf_cache[("match", b.index)] = vdot(gp2t(n.Normal()), ps) > 0
        return g

    def _blend_skin(self, b, spine, radius, a, z):
        """B-spline through rational arcs, with sections added until it is round between them."""
        margin = 0.04  # radians beyond each contact, so that edges never sit on the border
        closed = spine.IsPeriodic() and abs(z - a - spine.Period()) < 1e-9
        n = 24
        while True:
            ts = [a + (z - a) * i / n for i in range(n + 1)]
            rows, ws = [], []
            for t in ts:
                ct, _, x, y, ang = self._blend_frame(b, spine, t, ((a + z) / 2 - t) * 2e-3)
                half = (ang + 2 * margin) / 4  # two quadratic pieces
                w = math.cos(half)
                row = []
                for k in range(5):
                    th = -margin + k * half
                    rr = radius / w if k % 2 else radius
                    row.append(vadd(ct, vmul(x, rr * math.cos(th)), vmul(y, rr * math.sin(th))))
                rows.append(row)
                ws.append(w)
            params = TColStd_HArray1OfReal(1, n + 1)
            for i, t in enumerate(ts, 1):
                params.SetValue(i, t)

            def through(vals):
                arr = TColgp_HArray1OfPnt(1, n + 1)
                for i, v in enumerate(vals, 1):
                    arr.SetValue(i, gp_Pnt(*v))
                it = GeomAPI_Interpolate(arr, params, False, 1e-9)
                it.Perform()
                if not it.IsDone():
                    raise ConversionError("blend interpolation failed")
                return it.Curve()
            wc = through([(w, t, 0.0) for w, t in zip(ws, ts)])
            cols = [through([vmul(row[k], w if k % 2 else 1.0) for row, w in zip(rows, ws)]) for k in range(5)]
            nu = wc.NbPoles()
            poles, weights = TColgp_Array2OfPnt(1, nu, 1, 5), TColStd_Array2OfReal(1, nu, 1, 5)
            for k, col in enumerate(cols):
                for i in range(1, nu + 1):
                    w = wc.Pole(i).X() if k % 2 else 1.0
                    poles.SetValue(i, k + 1, gp_Pnt(*vmul(gp2t(col.Pole(i)), 1.0 / w)))
                    weights.SetValue(i, k + 1, w)
            uk, um = TColStd_Array1OfReal(1, wc.NbKnots()), TColStd_Array1OfInteger(1, wc.NbKnots())
            for i in range(1, wc.NbKnots() + 1):
                uk.SetValue(i, wc.Knot(i))
                um.SetValue(i, wc.Multiplicity(i))
            vk, vm = TColStd_Array1OfReal(1, 3), TColStd_Array1OfInteger(1, 3)
            for i, (kv, mv) in enumerate(((0.0, 3), (0.5, 2), (1.0, 3)), 1):
                vk.SetValue(i, kv)
                vm.SetValue(i, mv)
            g = Geom_BSplineSurface(poles, weights, uk, vk, um, vm, 3, 2, False, False)
            worst = max(abs(nearest_on_curve(spine, g.Value((t1 + t2) / 2, v), radius)[2] - radius)
                        for t1, t2 in zip(ts, ts[1:]) for v in (0.0, 0.25, 0.5, 1.0))
            if worst < 1e-4 or n >= 384:
                self.max_isect_dev = max(self.max_isect_dev, worst)
                return g
            n *= 2

    def _spun_analytic(self, s):
        """A circle spun about an axis in its own plane is a torus (or a sphere when the
        centre is on the axis).  Writing those as analytic surfaces keeps STEP readers from
        guessing which side of a boundary loop a face lies on."""
        p = self.node(s.profile)
        if p.tname != "CIRCLE":
            return None, None
        A = s.axis
        if abs(vdot(p.normal, A)) > 1e-9:
            return None, None
        d0 = vsub(p.centre, s.base)
        zc = vadd(s.base, vmul(A, vdot(d0, A)))
        d = vsub(p.centre, zc)
        R0 = vlen(d)
        r = p.radius
        Xc = p.x_axis
        if R0 < 1e-10:
            rho = s.x_axis
            if rho is None:
                rho = vsub(Xc, vmul(A, vdot(Xc, A)))
                if vlen(rho) < 1e-9:
                    rho = vcross(p.normal, Xc)
                    rho = vsub(rho, vmul(A, vdot(rho, A)))
            rho = vmul(rho, 1.0 / vlen(rho))
        else:
            if R0 < r:
                return None, None  # self-intersecting (apple) torus: keep the revolution
            rho = vmul(d, 1.0 / R0)
        T = vcross(A, rho)
        alpha = math.atan2(vdot(Xc, A), vdot(Xc, rho))
        sg = -1.0 if vdot(p.normal, T) > 0 else 1.0
        ax3 = gp_Ax3(pnt(zc if R0 >= 1e-10 else p.centre), dirn(A), dirn(rho))
        if R0 < 1e-10:
            g = Geom_SphericalSurface(ax3, r * S)

            def uvmap(u, v, a=alpha, k=sg):
                V = a + k * u
                V = math.atan2(math.sin(V), math.cos(V))
                return (v, V)
            self.stats["spun->sphere"] += 1
        else:
            g = Geom_ToroidalSurface(ax3, R0 * S, r * S)
            uvmap = lambda u, v, a=alpha, k=sg: (v, a + k * u)
            self.stats["spun->torus"] += 1
        return g, uvmap

    # ------------------------------------------------------------ curves
    def curve(self, idx):
        """Return Geom_Curve with the same parameter direction as the Parasolid curve."""
        if idx in self.curve_cache:
            return self.curve_cache[idx]
        c = self.node(idx)
        t = c.tname
        if t == "LINE":
            g = Geom_Line(pnt(c.pvec), dirn(c.direction))
        elif t == "CIRCLE":
            g = Geom_Circle(gp_Ax2(pnt(c.centre), dirn(c.normal), dirn(c.x_axis)), c.radius * S)
        elif t == "ELLIPSE":
            g = Geom_Ellipse(gp_Ax2(pnt(c.centre), dirn(c.normal), dirn(c.x_axis)),
                             c.major_radius * S, c.minor_radius * S)
        elif t == "B_CURVE":
            g = self.bcurve3d(c)
        elif t == "TRIMMED_CURVE":
            g = self.curve(c.basis_curve)
        elif t == "INTERSECTION":
            g = self.intersection_curve(c)
        elif t == "SP_CURVE":
            g = self.sp_curve(c)
        else:
            raise ConversionError(f"curve type {t} not supported")
        self.curve_cache[idx] = g
        self.stats["curve:" + t] += 1
        return g

    def curve_dir_sign(self, idx):
        """+1 if the Parasolid curve (with sense) runs along the OCC curve parameter."""
        c = self.node(idx)
        sg = 1 if c.sense == "+" else -1
        if c.tname == "TRIMMED_CURVE":
            sg *= self.curve_dir_sign(c.basis_curve)
        return sg

    def sp_curve(self, c):
        g, uvmap = self.surface(c.surface)
        if uvmap is None:
            raise ConversionError("curve given by the parameters of a blend surface")
        c2 = self.bcurve2d_eval(self.node(c.b_curve))
        t0, t1 = c2.FirstParameter(), c2.LastParameter()
        n = 60
        pts = []
        for i in range(n + 1):
            p2 = c2.Value(t0 + (t1 - t0) * i / n)
            U, V = uvmap(p2.X(), p2.Y())
            pts.append(g.Value(U, V))
        return self._interpolate(pts, False)

    def _interpolate(self, pts, periodic):
        clean = [pts[0]]
        for p in pts[1:]:
            if p.Distance(clean[-1]) > 1e-7:
                clean.append(p)
        if periodic and clean[-1].Distance(clean[0]) < 1e-6:
            clean.pop()
        arr = TColgp_HArray1OfPnt(1, len(clean))
        for i, p in enumerate(clean, 1):
            arr.SetValue(i, p)
        it = GeomAPI_Interpolate(arr, periodic, 1e-9)
        it.Perform()
        if not it.IsDone():
            raise ConversionError("interpolation failed")
        return it.Curve()

    # intersection curves --------------------------------------------------
    @staticmethod
    def _projector(surface):
        """Reusable point-to-surface projector.  Setting one up samples the whole surface, so
        doing that once per surface instead of once per point is what keeps this fast."""
        pr = GeomAPI_ProjectPointOnSurf()
        pr.Init(surface, *surface.Bounds())
        return pr

    def _foot(self, sidx, p):
        """(nearest point of a surface, unit normal there) or None."""
        s = self.node(sidx)
        if s.tname == "BLENDED_EDGE" and self._blend_spine(s)[1] > 1e-9:
            return self._blend_foot(s, p)[:2]  # exact, and not limited to the part that was built
        pr = self._projector_of(sidx)
        pr.Perform(p)
        if pr.NbPoints() == 0:
            return None
        n = GeomLProp_SLProps(self.surface(sidx)[0], *pr.LowerDistanceParameters(), 1, 1e-9)
        if not n.IsNormalDefined():
            return None
        return gp2t(pr.NearestPoint()), gp2t(n.Normal())

    def _blend_foot(self, b, p):
        """(nearest point on the tube around the spine of b, normal, is p past the spine's end)"""
        spine, radius = self._blend_spine(b)
        c, t, _ = nearest_on_curve(spine, p, radius)
        c, p = gp2t(c), gp2t(p)
        past = not spine.IsPeriodic() and min(abs(t - spine.FirstParameter()),
                                              abs(t - spine.LastParameter())) < 1e-9
        if past:  # go on straight
            d1 = gp_Vec()
            spine.D1(t, gp_Pnt(), d1)
            T = vmul(gp2t(d1), 1.0 / vlen(gp2t(d1)))
            c = vadd(c, vmul(T, vdot(vsub(p, c), T)))
        away = vsub(p, c)
        n = vmul(away, 1.0 / vlen(away))
        return vadd(c, vmul(n, radius)), n, past

    def _on_both(self, p, i1, i2, iters=12):
        """Newton-like projection of p onto the intersection of the surfaces i1 and i2."""
        x = gp2t(p)
        for k in range(iters):
            f1, f2 = self._foot(i1, gp_Pnt(*x)), self._foot(i2, gp_Pnt(*x))
            if f1 is None or f2 is None:
                return gp_Pnt(*x), False
            (q1, a), (q2, b) = f1, f2
            d1, d2 = vsub(q1, x), vsub(q2, x)
            if vlen(d1) < 1e-7 and vlen(d2) < 1e-7:
                return gp_Pnt(*x), True
            # x' = x + alpha a + beta b with a.(x'-q1)=0, b.(x'-q2)=0
            r1, r2 = vdot(a, d1), vdot(b, d2)
            ab = vdot(a, b)
            det = 1 - ab * ab
            if k == 0 and det < 0.01 and max(vlen(d1), vlen(d2)) < 1e-4:
                return p, True  # good enough; nearly tangent surfaces would push it sideways
            if det < 1e-12:
                return gp_Pnt(*x), False
            x = vadd(x, vmul(a, (r1 - ab * r2) / det), vmul(b, (r2 - ab * r1) / det))
        return gp_Pnt(*x), True

    def _projector_of(self, sidx):
        key = ("projector", sidx)
        if key not in self.surf_cache:
            self.surf_cache[key] = self._projector(self.surface(sidx)[0])
        return self.surf_cache[key]

    def _on_blend_bound(self, bound, p):
        """p moved onto the line where a blend touches one of its surfaces.  Boundary 0 belongs
        to the line on surface 1 and the other way round (seen in every file tried)."""
        b = self.node(bound.blend)
        spine, radius = self._blend_spine(b)
        centre = nearest_on_curve(spine, p, radius)[0]
        return self._blend_contact(b, 1 - bound.boundary, centre), True

    def intersection_curve(self, c):
        bound = next((s for s in map(self.node, c.surface) if s.tname == "BLEND_BOUND"), None)
        if bound is not None:
            def place(p):
                return self._on_blend_bound(bound, p)
        else:
            for i in c.surface:
                self.surface(i)

            def place(p):
                return self._on_both(p, *c.surface)
        chart = self.node(c.chart)
        pts = [pnt(h) for h in chart.hvec]
        lim0, lim1 = self.node(c.start), self.node(c.end)
        closed = lim0 is not None and lim0.type == "H"
        if lim0 is not None and lim0.type in "LT":
            q = pnt(lim0.hvec[0])
            if q.Distance(pts[0]) > 1e-7:
                pts.insert(0, q)
        if lim1 is not None and lim1.type in "LT":
            q = pnt(lim1.hvec[0])
            if q.Distance(pts[-1]) > 1e-7:
                pts.append(q)
        if closed and pts[0].Distance(pts[-1]) > 1e-6:
            pts.append(pts[0])
        # refine: insert midpoints that lie on both surfaces until the curve is accurate
        tol = 1e-4  # mm
        reach = 2 * (chart.chordal_error or 0) * S + tol  # the real curve stays this close to the chart
        for _ in range(8):
            cur = self._interpolate(pts, closed)
            new_pts = [pts[0]]
            worst = 0.0
            sac = ShapeAnalysis_Curve()
            for a, b in zip(pts[:-1], pts[1:]):
                mid_guess = gp_Pnt((a.X() + b.X()) / 2, (a.Y() + b.Y()) / 2, (a.Z() + b.Z()) / 2)
                proj = gp_Pnt()
                sac.Project(cur, mid_guess, 1e-7, proj, 0.0, True)
                m, ok = place(proj)
                dev = proj.Distance(m)
                if chart.chordal_error and dev > reach:  # went astray where the surfaces are tangent
                    ok, dev = False, 0.0
                    self.stats["intersection point rejected"] += 1
                worst = max(worst, dev)
                if dev > tol and ok and a.Distance(b) > 1e-4:
                    new_pts.append(m)
                new_pts.append(b)
            if worst <= tol or len(new_pts) == len(pts):
                self.max_isect_dev = max(self.max_isect_dev, worst)
                return cur
            pts = new_pts
        self.max_isect_dev = max(self.max_isect_dev, worst)
        return self._interpolate(pts, closed)

    # ------------------------------------------------------------ topology
    def vertex(self, idx):
        if idx in self.vertex_cache:
            return self.vertex_cache[idx]
        v = self.node(idx)
        p = pnt(self.node(v.point).pvec)
        tol = max((v.tolerance or 0) * S, 1e-7)
        B = BRep_Builder()
        tv = TopoDS_Vertex()
        B.MakeVertex(tv, p, tol)
        self.vertex_cache[idx] = (tv, p)
        return self.vertex_cache[idx]

    def _is_on_blend(self, idx):
        c = self.node(idx)
        while c.tname == "TRIMMED_CURVE":
            c = self.node(c.basis_curve)
        return c.tname == "SP_CURVE" and self.node(c.surface).tname == "BLENDED_EDGE"

    def _project_param(self, crv, p):
        pr = GeomAPI_ProjectPointOnCurve(p, crv)
        best = None
        if pr.NbPoints() > 0:
            best = (pr.LowerDistanceParameter(), pr.LowerDistance())
        # also consider the curve ends (projection may miss points just beyond them)
        for t in (crv.FirstParameter(), crv.LastParameter()):
            if abs(t) < 1e90:
                d = crv.Value(t).Distance(p)
                if best is None or d < best[1] - 1e-12:
                    best = (t, d)
        if best is None:
            raise ConversionError("projection onto curve failed")
        return best

    def edge(self, idx):
        """Return (TopoDS_Edge oriented along OCC curve parameter, reversed_flag).
        reversed_flag is True when the Parasolid edge direction is opposite to the OCC parameter."""
        if idx in self.edge_cache:
            return self.edge_cache[idx]
        e = self.node(idx)
        f_pos = self.node(e.fin)
        # find the positive fin and its partner
        fins = [f_pos]
        f = self.node(f_pos.other)
        while f is not None and f.index != f_pos.index and len(fins) < 50:
            fins.append(f)
            f = self.node(f.other)
        pos = next((f for f in fins if f.sense == "+"), None)
        neg = next((f for f in fins if f.sense == "-"), None)
        v_end = (pos.vertex if pos else None) or None
        v_start = (neg.vertex if neg else None) or None

        if e.curve:
            cidx = e.curve
        else:  # tolerant edge: use an SP-curve from one of the fins
            on_fins = [f.curve for f in fins if f.curve]
            # the parameters of a blend surface are not known here: prefer the other side
            on_fins.sort(key=self._is_on_blend)
            fc = on_fins[0] if on_fins else None
            if not fc:
                raise ConversionError(f"edge {idx} has no curve")
            cidx = fc
        crv = self.curve(cidx)
        sgn = self.curve_dir_sign(cidx)
        if not e.curve:
            # orientation of the fin curve relative to the edge is decided geometrically below
            sgn = 0

        tol = max((e.tolerance or 0) * S, 1e-7)
        periodic = crv.IsPeriodic()
        period = crv.Period() if periodic else None
        B = BRep_Builder()
        te = TopoDS_Edge()
        B.MakeEdge(te, crv, tol)

        if v_start is None and v_end is None:
            # ring edge
            t0 = crv.FirstParameter()
            t1 = t0 + period if periodic else crv.LastParameter()
            p = crv.Value(t0)
            tv = TopoDS_Vertex()
            B.MakeVertex(tv, p, tol)
            va = vb = tv
            rev = sgn < 0
        else:
            va_, pa = self.vertex(v_start)
            vb_, pb = self.vertex(v_end)
            ta, _ = self._project_param(crv, pa)
            tb, _ = self._project_param(crv, pb)
            if sgn == 0:
                if periodic:
                    raise ConversionError("periodic tolerant edge curve")
                sgn = 1 if tb >= ta else -1
            if sgn > 0:
                t0, t1, va, vb = ta, tb, va_, vb_
                rev = False
            else:
                t0, t1, va, vb = tb, ta, vb_, va_
                rev = True
            if periodic:
                while t1 <= t0 + 1e-12:
                    t1 += period
                if v_start == v_end:
                    t1 = t0 + period if abs(t1 - t0) < 1e-9 or abs(t1 - t0 - period) < 1e-9 else t1
                while t1 - t0 > period + 1e-9:
                    t1 -= period
            elif t1 <= t0 and crv.IsClosed():  # the edge ends (or starts) where the curve closes
                if abs(t1 - crv.FirstParameter()) < 1e-9:
                    t1 = crv.LastParameter()
                elif abs(t0 - crv.LastParameter()) < 1e-9:
                    t0 = crv.FirstParameter()
            if not periodic and t1 < t0:
                raise ConversionError(f"edge {idx}: parameter order inconsistent")
        vf = TopoDS.Vertex(va.Oriented(TopAbs_FORWARD))
        vl = TopoDS.Vertex(vb.Oriented(TopAbs_REVERSED))
        B.Add(te, vf)
        B.Add(te, vl)
        B.Range(te, t0, t1)
        B.UpdateVertex(vf, t0, te, tol)
        B.UpdateVertex(vl, t1, te, tol)
        self.edge_cache[idx] = (te, rev)
        return te, rev

    def face(self, idx):
        fa = self.node(idx)
        g, uvmap = self.surface(fa.surface)
        snode = self.node(fa.surface)
        ps_same = (fa.sense == snode.sense)
        match = self.natural_normal_match(fa.surface)
        forward = (ps_same == match)
        B = BRep_Builder()
        tf = TopoDS_Face()
        B.MakeFace(tf, g, 1e-7)
        lp = self.node(fa.loop)
        wires, tip = [], None
        while lp is not None:
            w = TopoDS_Wire()
            B.MakeWire(w)
            start = self.node(lp.fin)
            f = start
            count = 0
            while True:
                if f.edge:
                    te, rev = self.edge(f.edge)
                    along = (f.sense == "+") != rev  # fin runs along OCC parameter?
                    B.Add(w, te.Oriented(TopAbs_FORWARD if along else TopAbs_REVERSED))
                else:
                    self.stats["isolated_loop"] += 1
                    tip = f.vertex or tip
                f = self.node(f.forward)
                count += 1
                if f is None or f.index == start.index or count > 100000:
                    break
            if not forward:
                w = TopoDS.Wire(w.Reversed())
            if w.NbChildren():  # a loop that is only the tip of a cone has no edges
                wires.append(w)
            lp = self.node(lp.next)
        if tip and len(wires) == 1 and wires[0].NbChildren() > 1:
            wires = [self._wire_with_tip(tf, g, wires[0], tip)]
        for w in wires:
            B.Add(tf, w)
        if not forward:
            tf = TopoDS.Face(tf.Reversed())
        self.stats["faces"] += 1
        return tf

    def _wire_with_tip(self, tf, g, wire, tip):
        """Join the boundary around the tip of a cone (or of another surface of revolution) to the
        tip by a seam.  Open CASCADE only does this by itself for a boundary of a single circle."""
        B = BRep_Builder()
        tv, tp = self.vertex(tip)
        period = 2 * math.pi
        sas = ShapeAnalysis_Surface(g)
        uv_tip = sas.ValueOfUV(tp, 1e-7)
        edges = []
        it = TopoDS_Iterator(wire)
        while it.More():
            edges.append(TopoDS.Edge(it.Value()))
            it.Next()
        # walk along the boundary in its own direction and add up the turns
        us = []
        for e in edges:
            ad = BRepAdaptor_Curve(e)
            t0, t1 = ad.FirstParameter(), ad.LastParameter()
            if e.Orientation() == TopAbs_REVERSED:
                t0, t1 = t1, t0
            us.append([sas.ValueOfUV(ad.Value(t0 + (t1 - t0) * k / 8), 1e-7) for k in range(9)])
        turn = 0.0
        for row in us:
            for a, b in zip(row, row[1:]):
                turn += math.remainder(b.X() - a.X(), period)
        if abs(abs(turn) - period) > 0.1:
            return wire  # the boundary does not go round the tip
        d = 1.0 if turn > 0 else -1.0
        u0, v0, vt = us[0][0].X(), us[0][0].Y(), uv_tip.Y()
        exp = TopExp_Explorer(edges[0], TopAbs_VERTEX)
        start = None
        while exp.More():
            if exp.Current().Orientation() == TopAbs_FORWARD:
                start = TopoDS.Vertex(exp.Current())
            exp.Next()
        up = vt > v0
        seam = TopoDS_Edge()
        B.MakeEdge(seam, g.UIso(u0), 1e-7)
        first, last = (start, tv) if up else (tv, start)
        B.Add(seam, first.Oriented(TopAbs_FORWARD))
        B.Add(seam, last.Oriented(TopAbs_REVERSED))
        there, back = (Geom2d_Line(gp_Pnt2d(u, 0.0), gp_Dir2d(0.0, 1.0)) for u in (u0 + d * period, u0))
        B.UpdateEdge(seam, *((there, back) if up else (back, there)), tf, 1e-7)
        B.Range(seam, min(v0, vt), max(v0, vt))
        point = TopoDS_Edge()
        B.MakeEdge(point)
        B.Degenerated(point, True)
        B.UpdateEdge(point, Geom2d_Line(gp_Pnt2d(u0 + (d - 1) * math.pi, vt), gp_Dir2d(1.0, 0.0)), tf, 1e-7)
        B.Range(point, 0.0, period)
        B.Add(point, tv.Oriented(TopAbs_FORWARD))
        B.Add(point, tv.Oriented(TopAbs_REVERSED))
        out = TopoDS_Wire()
        B.MakeWire(out)
        for e in edges:
            B.Add(out, e)
        B.Add(out, seam.Oriented(TopAbs_FORWARD if up else TopAbs_REVERSED))
        B.Add(out, point.Oriented(TopAbs_REVERSED if d > 0 else TopAbs_FORWARD))
        B.Add(out, seam.Oriented(TopAbs_REVERSED if up else TopAbs_FORWARD))
        return out

    # natural-normal comparison between the Parasolid definition and the OCC surface
    def ps_surface_eval(self, s, u, v):
        t = s.tname
        if t == "PLANE":
            y = vcross(s.normal, s.x_axis)
            return vadd(s.pvec, vmul(s.x_axis, u), vmul(y, v))
        if t == "CYLINDER":
            y = vcross(s.axis, s.x_axis)
            e = vadd(vmul(s.x_axis, math.cos(u)), vmul(y, math.sin(u)))
            return vadd(s.pvec, vmul(e, s.radius), vmul(s.axis, v))
        if t == "CONE":
            y = vcross(s.axis, s.x_axis)
            e = vadd(vmul(s.x_axis, math.cos(u)), vmul(y, math.sin(u)))
            tan_a = s.sin_half_angle / s.cos_half_angle
            return vadd(s.pvec, vmul(s.axis, v), vmul(e, s.radius + v * tan_a))
        if t == "SPHERE":
            y = vcross(s.axis, s.x_axis)
            e = vadd(vmul(s.x_axis, math.cos(u)), vmul(y, math.sin(u)))
            return vadd(s.centre, vmul(e, s.radius * math.cos(v)), vmul(s.axis, s.radius * math.sin(v)))
        if t == "TORUS":
            y = vcross(s.axis, s.x_axis)
            e = vadd(vmul(s.x_axis, math.cos(u)), vmul(y, math.sin(u)))
            return vadd(s.centre, vmul(e, s.major_radius + s.minor_radius * math.cos(v)),
                        vmul(s.axis, s.minor_radius * math.sin(v)))
        if t == "SPUN_SURF":
            p = self.node(s.profile)
            if p.tname != "CIRCLE":
                return None
            yc = vcross(p.normal, p.x_axis)
            C = vadd(p.centre, vmul(p.x_axis, p.radius * math.cos(u)), vmul(yc, p.radius * math.sin(u)))
            A = s.axis
            w = vsub(C, s.base)
            # Rodrigues rotation of w by angle v about A
            wr = vadd(vmul(w, math.cos(v)), vmul(vcross(A, w), math.sin(v)),
                      vmul(A, vdot(A, w) * (1 - math.cos(v))))
            return vadd(s.base, wr)
        return None

    def natural_normal_match(self, sidx):
        key = ("match", sidx)
        if key in self.surf_cache:
            return self.surf_cache[key]
        s = self.node(sidx)
        g, uvmap = self.surface(sidx)
        if s.tname in ("B_SURFACE", "SWEPT_SURF"):
            res = True
        elif s.tname == "OFFSET_SURF":
            res = self.natural_normal_match(s.surface)
        elif s.tname == "BLENDED_EDGE":
            return self.surf_cache[key]  # set by blend_surface()
        elif s.tname == "SPUN_SURF" and self.node(s.profile).tname != "CIRCLE":
            # Parasolid: u = profile parameter, v = angle; OCC: U = angle, V = profile parameter
            res = False
        else:
            res = None
            for (u, v) in [(0.3, 0.0011), (1.1, 0.0023), (2.0, -0.0017), (0.7, 0.4), (1.3, 0.9)]:
                p0 = self.ps_surface_eval(s, u, v)
                h = 1e-6
                pu = self.ps_surface_eval(s, u + h, v)
                pv = self.ps_surface_eval(s, u, v + h)
                du, dv = vsub(pu, p0), vsub(pv, p0)
                nps = vcross(du, dv)
                if vlen(nps) <= 1e-6 * vlen(du) * vlen(dv):  # relative: tiny surfaces are fine
                    continue
                U, V = uvmap(u, v)
                q = g.Value(U, V)
                if q.Distance(pnt(p0)) > 1e-6:
                    raise ConversionError(f"surface mapping mismatch for {s}: {q.Distance(pnt(p0))}")
                pr = GeomLProp_SLProps(g, U, V, 1, 1e-9)
                if not pr.IsNormalDefined():
                    continue
                res = vdot(gp2t(pr.Normal()), nps) > 0
                break
            if res is None:
                raise ConversionError(f"cannot determine normal of {s}")
        self.surf_cache[key] = res
        return res

    # ------------------------------------------------------------ attributes
    def attributes(self, idx, ident):
        """Yield the field-value lists of attributes named `ident` attached to node idx."""
        n = self.node(idx)
        a = self.node(n.f.get("attributes_groups")) if n is not None else None
        seen = 0
        while a is not None and seen < 10000:
            seen += 1
            if a.tname == "ATTRIBUTE":
                d = self.node(a.definition)
                if d is not None and self.node(d.identifier).string == ident:
                    yield [self.node(fi) for fi in a.fields]
            a = self.node(a.next)

    def name_of(self, idx, default):
        for flds in self.attributes(idx, "SDL/TYSA_NAME"):
            if flds and flds[0] is not None:
                v = flds[0].values
                return v if isinstance(v, str) else "".join(chr(c) for c in v)
        return default

    def colour_of(self, idx):
        for flds in self.attributes(idx, "SDL/TYSA_COLOUR"):
            if flds and flds[0] is not None and len(flds[0].values) >= 3:
                return tuple(flds[0].values[:3])
        return None

    # ------------------------------------------------------------ bodies
    def body(self, bidx):
        """Build a body: one solid per solid region, plus an open shell for faces that bound none
        (sheet bodies)."""
        b = self.node(bidx)
        if not any(self.node(sh.face) or self.node(sh.front_face) for sh in self._shells(b)):
            raise ConversionError(f"{b} has no faces (wire or empty body)")
        B = BRep_Builder()
        comp = TopoDS_Compound()
        B.MakeCompound(comp)
        r = self.node(b.region)
        nsolids = 0
        while r is not None:
            if r.type == "S":
                solid = TopoDS_Solid()
                B.MakeSolid(solid)
                sh = self.node(r.shell)
                while sh is not None:
                    shell = TopoDS_Shell()
                    B.MakeShell(shell)
                    f = self.node(sh.face)
                    while f is not None:
                        tf = self.face(f.index)
                        self.face_shapes.setdefault(bidx, []).append((f.index, tf))
                        B.Add(shell, tf)
                        f = self.node(f.next)
                    f = self.node(sh.front_face)
                    while f is not None:
                        tf = self.face(f.index)
                        self.face_shapes.setdefault(bidx, []).append((f.index, tf))
                        B.Add(shell, TopoDS.Face(tf.Reversed()))
                        f = self.node(f.next_front)
                    shell.Closed(True)
                    B.Add(solid, shell)
                    sh = self.node(sh.next)
                B.Add(comp, solid)
                nsolids += 1
            r = self.node(r.next)
        done = {i for i, _ in self.face_shapes.get(bidx, [])}
        for sh in self._shells(b):
            shell = TopoDS_Shell()
            B.MakeShell(shell)
            n = 0
            for first, following in (("face", "next"), ("front_face", "next_front")):
                f = self.node(sh.f[first])
                while f is not None:
                    if f.index not in done:
                        done.add(f.index)
                        tf = self.face(f.index)
                        self.face_shapes.setdefault(bidx, []).append((f.index, tf))
                        B.Add(shell, tf)
                        n += 1
                    f = self.node(f.f[following])
            if n:
                B.Add(comp, shell)
        return comp, nsolids

    def _shells(self, b):
        r = self.node(b.region)
        while r is not None:
            sh = self.node(r.shell)
            while sh is not None:
                yield sh
                sh = self.node(sh.next)
            r = self.node(r.next)

    def transform(self, tidx):
        t = self.node(tidx)
        if t is None:
            return None
        m = t.rotation_matrix
        tr = gp_Trsf()
        tv = t.translation_vector
        tr.SetValues(m[0], m[1], m[2], tv[0] * S,
                     m[3], m[4], m[5], tv[1] * S,
                     m[6], m[7], m[8], tv[2] * S)
        if t.scale not in (None, 1.0):
            sc = gp_Trsf()
            sc.SetScaleFactor(t.scale)
            tr = sc.Multiplied(tr)
        return tr

    def parts(self):
        """Return [(body_index, name, shape, transform or None)] for every body in the file."""
        root = self.node(1)
        out = []
        built = {}  # a part used several times in an assembly is built only once
        if root.tname == "BODY":
            shp, _ = self.body(root.index)
            out.append((root.index, self.name_of(root.index, "body1"), shp, None))
        elif root.tname == "ASSEMBLY":
            inst = self.node(root.sub_instance)
            k = 0
            while inst is not None:
                k += 1
                part = self.node(inst.part)
                if part.tname != "BODY":
                    raise ConversionError("nested assemblies are not supported")
                if part.index not in built:
                    built[part.index], _ = self.body(part.index)
                out.append((part.index, self.name_of(part.index, f"body{k}"), built[part.index],
                            self.transform(inst.transform)))
                inst = self.node(inst.next_in_part)
        elif root.tname in ("POINTER_LIS_BLOCK", "PART_XMT_BLOCK"):
            for k, e in enumerate(root.entries, 1):
                if e and self.node(e).tname == "BODY":
                    shp, _ = self.body(e)
                    out.append((e, self.name_of(e, f"body{k}"), shp, None))
        else:
            raise ConversionError(f"root node {root.tname} not supported")
        return out


def _fix(shape, orient_shells):
    sf = ShapeFix_Shape(shape)
    sf.SetPrecision(1e-6)
    sf.SetMinTolerance(1e-7)
    sf.SetMaxTolerance(1e-2)
    if not orient_shells:
        sf.FixSolidTool().FixShellOrientationMode = 0
    sf.Perform()
    fixed = sf.Shape()
    volume = mesh_volume(fixed) if TopExp_Explorer(fixed, TopAbs_SOLID).More() else 0.0
    return fixed, BRepCheck_Analyzer(fixed).IsValid(), volume, sf.Context()


def fix_and_check(shape):
    """Repair the shape, then report (shape, is it valid, volume, context of replacements).

    Working out shell orientation again is slow on solids with inner voids, and Parasolid has
    already stored it, so it is only done when the result is invalid or inside out."""
    result = _fix(shape, orient_shells=False)
    _, ok, volume, _ = result
    if ok and (volume > 0 or not TopExp_Explorer(shape, TopAbs_SOLID).More()):
        return result
    return _fix(shape, orient_shells=True)


def mesh_volume(shape, deflection=None, angle=0.1):
    """Volume from a fine tessellation: 0.005 mm, coarser for parts larger than half a metre.  (OCC's analytic GProp integration is unreliable on
    faces of periodic surfaces trimmed by helical edges, e.g. modelled threads.)"""
    from OCP.BRepMesh import BRepMesh_IncrementalMesh
    from OCP.BRepTools import BRepTools
    from OCP.IMeshTools import IMeshTools_Parameters
    from OCP.Message import Message_ProgressRange
    if deflection is None:
        box = Bnd_Box()
        BRepBndLib.Add_s(shape, box)
        size = 0.0 if box.IsVoid() else box.CornerMin().Distance(box.CornerMax())
        deflection = max(0.005, size * 1e-5)
    par = IMeshTools_Parameters()
    par.Deflection, par.Angle = deflection, angle
    # Fewer points inside faces: about twice as fast, and the volume moves by only ~0.001 %.
    par.DeflectionInterior, par.AngleInterior = 2 * deflection, 5 * angle
    BRepMesh_IncrementalMesh(shape, par, Message_ProgressRange())
    props = GProp_GProps()
    BRepGProp.VolumeProperties_s(shape, props, False, False, True)  # True: use the triangles
    BRepTools.Clean_s(shape)  # drop the triangulation so it is not written to STEP
    return props.Mass()


def new_document():
    """An empty document in millimetres."""
    from OCP.TDocStd import TDocStd_Document
    from OCP.TCollection import TCollection_ExtendedString
    from OCP.XCAFApp import XCAFApp_Application
    from OCP.XCAFDoc import XCAFDoc_DocumentTool
    doc = TDocStd_Document(TCollection_ExtendedString("XmlOcaf", True))
    XCAFApp_Application.GetApplication_s().InitDocument(doc)
    XCAFDoc_DocumentTool.SetLengthUnit_s(doc, 0.001)
    return doc


def write_step(path, assembly_name, parts):
    """parts: list of (name, shape, gp_Trsf or None, default_rgb, [(face, rgb), ...])
    Returns the document that was written."""
    from OCP.TCollection import TCollection_ExtendedString
    from OCP.XCAFDoc import XCAFDoc_DocumentTool, XCAFDoc_ColorType
    from OCP.TDataStd import TDataStd_Name
    from OCP.STEPCAFControl import STEPCAFControl_Writer
    from OCP.Quantity import Quantity_Color, Quantity_TypeOfColor
    from OCP.TopLoc import TopLoc_Location

    doc = new_document()
    st = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    ct = XCAFDoc_DocumentTool.ColorTool_s(doc.Main())
    surf = XCAFDoc_ColorType.XCAFDoc_ColorSurf

    def qcol(rgb):
        return Quantity_Color(rgb[0], rgb[1], rgb[2], Quantity_TypeOfColor.Quantity_TOC_sRGB)

    root = st.NewShape()
    TDataStd_Name.Set_s(root, TCollection_ExtendedString(assembly_name, True))
    for name, shape, trsf, default_rgb, face_cols in parts:
        lab = st.AddShape(shape, False)
        TDataStd_Name.Set_s(lab, TCollection_ExtendedString(name, True))
        if default_rgb is not None:
            ct.SetColor(lab, qcol(default_rgb), surf)
        for face, rgb in face_cols:
            sub = st.AddSubShape(lab, face)
            if not sub.IsNull():
                ct.SetColor(sub, qcol(rgb), surf)
        loc = TopLoc_Location(trsf) if trsf is not None else TopLoc_Location()
        comp = st.AddComponent(root, lab, loc)
        TDataStd_Name.Set_s(comp, TCollection_ExtendedString(name, True))
    st.UpdateAssemblies()

    w = STEPCAFControl_Writer()  # creating the writer registers the parameters set below
    for key, val in (("write.step.schema", "AP214IS"), ("write.step.unit", "MM")):
        if not Interface_Static.SetCVal_s(key, val):
            raise ConversionError(f"cannot set {key}")
    # State the largest real tolerance in the file.  The default (average) is smaller than the
    # gaps at Parasolid's tolerant edges, which strict importers may then report as faults.
    if not Interface_Static.SetIVal_s("write.precision.mode", 1):
        raise ConversionError("cannot set write.precision.mode")
    w.SetColorMode(True)
    w.SetNameMode(True)
    if not w.Transfer(doc, STEPControl_AsIs):
        raise ConversionError("STEP transfer failed")
    if w.Write(path) != IFSelect_RetDone:
        raise ConversionError("STEP write failed")
    _encode_non_ascii(path)
    return doc


def _encode_non_ascii(path):
    """Rewrite raw UTF-8 text (e.g. Korean names) in the ISO 10303-21 \\X2\\ form, which every
    STEP reader must understand; OCC itself writes the raw bytes."""
    import re
    with open(path, "rb") as fh:
        data = fh.read()
    if data.isascii():
        return
    text = re.sub(r"[^\x00-\x7f]+",
                  lambda m: "\\X2\\" + m[0].encode("utf-16-be").hex().upper() + "\\X0\\",
                  data.decode("utf-8"))
    with open(path, "w", encoding="ascii", newline="") as fh:
        fh.write(text)


def convert(src, dst, log=print, report=None, keep=None):
    """Convert src to dst. If `report` is a list, one dict per part is appended to it.
    If `keep` is a list, the written document is appended to it (for the preview)."""
    from OCP.TopAbs import TopAbs_FACE
    xt = XTFile(src)
    log(f"read {src}: {len(xt.nodes)} nodes ({xt.modeller.split('version')[-1].strip()})")
    cv = Converter(xt)
    out_parts = []
    all_ok = True
    checked = {}  # body index -> result, for parts used several times
    for bidx, name, shp, tr in cv.parts():
        if bidx not in checked:
            checked[bidx] = fix_and_check(shp)
        fixed, ok, vol, ctx = checked[bidx]
        all_ok &= ok
        # colours: the most common face colour becomes the part colour, others go on faces
        cols = []
        for fidx, tf in cv.face_shapes.get(bidx, []):
            rgb = cv.colour_of(fidx)
            if rgb is None:
                continue
            nf = ctx.Apply(tf)
            if not nf.IsNull() and nf.ShapeType() == TopAbs_FACE:
                cols.append((nf, rgb))
        counts = Counter(rgb for _, rgb in cols)
        default = counts.most_common(1)[0][0] if counts else None
        face_cols = [(f, rgb) for f, rgb in cols if rgb != default]
        nfaces = len(cv.face_shapes.get(bidx, []))
        log(f"  {name}: {nfaces} faces, valid solid={ok}, volume={vol:.3f} mm^3")
        if report is not None:
            report.append({"name": name, "faceCount": nfaces, "valid": bool(ok), "volumeMm3": vol})
        out_parts.append((name, fixed, tr, default, face_cols))
    log(f"  intersection curves approximated within {cv.max_isect_dev:.1e} mm")
    asm_name = src.replace("\\", "/").rsplit("/", 1)[-1].rsplit(".", 1)[0]
    asm_name = unicodedata.normalize("NFC", asm_name)  # macOS may give decomposed Hangul
    doc = write_step(dst, asm_name, out_parts)
    if keep is not None:
        keep.append(doc)
    log(f"wrote {dst}")
    return all_ok


def quiet_occ():
    """Keep Open CASCADE's own transfer statistics off the console."""
    from OCP.Message import Message, Message_Gravity
    try:
        for pr in Message.DefaultMessenger_s().Printers():
            pr.SetTraceLevel(Message_Gravity.Message_Fail)
    except Exception:
        pass


def main(argv):
    if len(argv) < 2:
        print(__doc__)
        return 2
    src = argv[1]
    dst = argv[2] if len(argv) > 2 else src.rsplit(".", 1)[0] + ".step"
    quiet_occ()
    try:
        with open(src, "rb") as fh:
            head = fh.read(65536)
    except OSError as e:
        print(f"오류: 파일을 열 수 없습니다: {src} ({e.strerror})")
        return 1
    if b"\0" in head or b"**END_OF_HEADER" not in head:
        print(f"오류: 텍스트 형식 Parasolid(.x_t) 파일이 아닙니다: {src}")
        return 1
    try:
        ok = convert(src, dst)
    except (ConversionError, XTError) as e:
        print(f"오류: 변환하지 못했습니다 ({src}): {e}")
        return 1
    except (ValueError, IndexError, KeyError, AttributeError, TypeError) as e:
        print(f"오류: 파일이 손상됐거나 아직 처리하지 못하는 구조입니다 ({src}): {type(e).__name__}: {e}")
        return 1
    if not ok:
        print("주의: 형상 검사를 통과하지 못한 부품이 있습니다 (valid solid=False). CAD에서 꼭 확인하세요.")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
