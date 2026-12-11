"""Parasolid XT (text, .x_t) reader.

Implements the transmit-file layout described in the public
"Parasolid XT Format Reference" (Siemens / UGS, 2006):
  * text header, flag 'T', modeller version, schema key, user-field size
  * nodes: <type> [embedded-schema info on first use] [var-length] <index> <fields...>
  * terminator: type 1, index 0
Embedded schemas (Parasolid V14+) are expressed as edits against the
V13 base schema SCH_13006, which is reproduced in BASE_SCHEMA below.
Files without an embedded schema use the layout of their own schema version;
plain_schema() knows how those differ from the base.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

# ---------------------------------------------------------------------------
# Base schema (SCH_13006).  Each node type -> list of (name, type, n_elts)
#   n_elts: 0 scalar, 1 variable-length, n>1 fixed array
# ---------------------------------------------------------------------------

_CURVE_COMMON = [("node_id", "d", 0), ("attributes_groups", "p", 0), ("owner", "p", 0),
                 ("next", "p", 0), ("previous", "p", 0), ("geometric_owner", "p", 0),
                 ("sense", "c", 0)]
_SURF_COMMON = list(_CURVE_COMMON)


def _f(spec: str):
    out = []
    for item in spec.split():
        name, t = item.split(":")
        n = 0
        m = re.match(r"(\w)\[(\d*)\]", t)
        if m:
            t = m.group(1)
            n = int(m.group(2)) if m.group(2) else 1
        out.append((name, t, n))
    return out


BASE_SCHEMA: dict[int, tuple[str, list]] = {
    10: ("ASSEMBLY", _f("highest_node_id:d attributes_groups:p attribute_chains:p list:p surface:p curve:p "
                        "point:p key:p res_size:f res_linear:f ref_instance:p next:p previous:p state:u "
                        "owner:p type:u sub_instance:p")),
    11: ("INSTANCE", _f("node_id:d attributes_groups:p type:u part:p transform:p assembly:p next_in_part:p "
                        "prev_in_part:p next_of_part:p prev_of_part:p")),
    12: ("BODY", _f("highest_node_id:d attributes_groups:p attribute_chains:p surface:p curve:p point:p key:p "
                    "res_size:f res_linear:f ref_instance:p next:p previous:p state:u owner:p body_type:u nom_geom_state:u "
                    "shell:p boundary_surface:p boundary_curve:p boundary_point:p region:p edge:p vertex:p")),
    13: ("SHELL", _f("node_id:d attributes_groups:p body:p next:p face:p edge:p vertex:p region:p front_face:p")),
    14: ("FACE", _f("node_id:d attributes_groups:p tolerance:f next:p previous:p loop:p shell:p surface:p sense:c "
                    "next_on_surface:p previous_on_surface:p next_front:p previous_front:p front_shell:p")),
    15: ("LOOP", _f("node_id:d attributes_groups:p fin:p face:p next:p")),
    16: ("EDGE", _f("node_id:d attributes_groups:p tolerance:f fin:p previous:p next:p curve:p "
                    "next_on_curve:p previous_on_curve:p owner:p")),
    17: ("FIN", _f("attributes_groups:p loop:p forward:p backward:p vertex:p other:p edge:p curve:p "
                   "next_at_vx:p sense:c")),
    18: ("VERTEX", _f("node_id:d attributes_groups:p fin:p previous:p next:p point:p tolerance:f owner:p")),
    19: ("REGION", _f("node_id:d attributes_groups:p body:p next:p previous:p shell:p type:c")),
    29: ("POINT", _f("node_id:d attributes_groups:p owner:p next:p previous:p pvec:v")),
    30: ("LINE", _CURVE_COMMON + _f("pvec:v direction:v")),
    31: ("CIRCLE", _CURVE_COMMON + _f("centre:v normal:v x_axis:v radius:f")),
    32: ("ELLIPSE", _CURVE_COMMON + _f("centre:v normal:v x_axis:v major_radius:f minor_radius:f")),
    38: ("INTERSECTION", _CURVE_COMMON + _f("surface:p[2] chart:p start:p end:p")),
    40: ("CHART", _f("base_parameter:f base_scale:f chart_count:d chordal_error:f angular_error:f "
                     "parameter_error:f[2] hvec:h[]")),
    41: ("LIMIT", _f("type:c hvec:h[]")),
    45: ("BSPLINE_VERTICES", _f("vertices:f[]")),
    50: ("PLANE", _SURF_COMMON + _f("pvec:v normal:v x_axis:v")),
    51: ("CYLINDER", _SURF_COMMON + _f("pvec:v axis:v radius:f x_axis:v")),
    52: ("CONE", _SURF_COMMON + _f("pvec:v axis:v radius:f sin_half_angle:f cos_half_angle:f x_axis:v")),
    53: ("SPHERE", _SURF_COMMON + _f("centre:v radius:f axis:v x_axis:v")),
    54: ("TORUS", _SURF_COMMON + _f("centre:v axis:v major_radius:f minor_radius:f x_axis:v")),
    56: ("BLENDED_EDGE", _SURF_COMMON + _f("blend_type:c surface:p[2] spine:p range:f[2] thumb_weight:f[2] "
                                         "boundary:p[2] start:p end:p")),
    59: ("BLEND_BOUND", _SURF_COMMON + _f("boundary:n blend:p")),
    60: ("OFFSET_SURF", _SURF_COMMON + _f("check:c true_offset:l surface:p offset:f scale:f")),
    67: ("SWEPT_SURF", _SURF_COMMON + _f("section:p sweep:v scale:f")),
    68: ("SPUN_SURF", _SURF_COMMON + _f("profile:p base:v axis:v start:v end:v start_param:f end_param:f "
                                      "x_axis:v scale:f")),
    70: ("LIST", _f("node_id:d owner:p next:p previous:p list_type:d list_length:d block_length:d "
                    "size_of_entry:d list_block:p")),
    74: ("POINTER_LIS_BLOCK", _f("n_entries:d next_block:p entries:p[]")),
    79: ("ATT_DEF_ID", _f("string:c[]")),
    80: ("ATTRIB_DEF", _f("next:p identifier:p type_id:d actions:u[8] field_names:p legal_owners:l[14] fields:u[]")),
    81: ("ATTRIBUTE", _f("node_id:d definition:p owner:p next:p previous:p next_of_type:p "
                         "previous_of_type:p fields:p[]")),
    82: ("INT_VALUES", _f("values:d[]")),
    83: ("REAL_VALUES", _f("values:f[]")),
    84: ("CHAR_VALUES", _f("values:c[]")),
    85: ("POINT_VALUES", _f("values:v[]")),
    86: ("VECTOR_VALUES", _f("values:v[]")),
    87: ("AXIS_VALUES", _f("values:v[]")),
    88: ("TAG_VALUES", _f("values:d[]")),
    89: ("DIRECTION_VALUES", _f("values:v[]")),
    90: ("GROUP", _f("node_id:d attributes_groups:p owner:p next:p previous:p type:u first_member:p")),
    91: ("MEMBER_OF_GROUP", _f("dummy_node_id:d owning_group:p owner:p next:p previous:p next_member:p "
                               "previous_member:p")),
    98: ("UNICODE_VALUES", _f("values:w[]")),
    100: ("TRANSFORM", _f("node_id:d owner:p next:p previous:p rotation_matrix:f[9] translation_vector:v "
                         "scale:f flag:d perspective_vector:v")),
    101: ("WORLD", _f("assembly:p attribute:p body:p transform:p surface:p curve:p point:p alive:l "
                      "attrib_def:p highest_id:d current_id:d")),
    102: ("KEY", _f("string:c[]")),
    120: ("PE_SURF", _SURF_COMMON + _f("type:c data:p tf:p internal_geom:p[]")),
    121: ("INT_PE_DATA", _f("geom_type:d real_array:p int_array:p")),
    122: ("EXT_PE_DATA", _f("key:p real_array:p int_array:p")),
    124: ("B_SURFACE", _SURF_COMMON + _f("nurbs:p data:p")),
    125: ("SURFACE_DATA", _f("original_uint:i original_vint:i extended_uint:i extended_vint:i self_int:u "
                            "original_u_start:c original_u_end:c original_v_start:c original_v_end:c "
                            "extended_u_start:c extended_u_end:c extended_v_start:c extended_v_end:c "
                            "analytic_form_type:c swept_form_type:c spun_form_type:c blend_form_type:c "
                            "analytic_form:p swept_form:p spun_form:p blend_form:p")),
    126: ("NURBS_SURF", _f("u_periodic:l v_periodic:l u_degree:n v_degree:n n_u_vertices:d n_v_vertices:d "
                          "u_knot_type:u v_knot_type:u n_u_knots:d n_v_knots:d rational:l u_closed:l "
                          "v_closed:l surface_form:u vertex_dim:n bspline_vertices:p u_knot_mult:p "
                          "v_knot_mult:p u_knots:p v_knots:p")),
    127: ("KNOT_MULT", _f("mult:n[]")),
    128: ("KNOT_SET", _f("knots:f[]")),
    130: ("PE_CURVE", _CURVE_COMMON + _f("type:c data:p tf:p internal_geom:p[]")),
    133: ("TRIMMED_CURVE", _CURVE_COMMON + _f("basis_curve:p point_1:v point_2:v parm_1:f parm_2:f")),
    134: ("B_CURVE", _CURVE_COMMON + _f("nurbs:p data:p")),
    135: ("CURVE_DATA", _f("self_int:u analytic_form:p")),
    136: ("NURBS_CURVE", _f("degree:n n_vertices:d vertex_dim:n n_knots:d knot_type:u periodic:l closed:l "
                           "rational:l curve_form:u bspline_vertices:p knot_mult:p knots:p")),
    137: ("SP_CURVE", _CURVE_COMMON + _f("surface:p b_curve:p original:p tolerance_to_original:f")),
    163: ("HELIX_SU_FORM", _f("axis_pt:v axis_dir:v hand:c turns:i pitch:f gap:f tol:f")),
    184: ("HELIX_CU_FORM", _f("axis_pt:v axis_dir:v point:v hand:c turns:i pitch:f tol:f")),
    141: ("GEOMETRIC_OWNER", _f("owner:p next:p previous:p shared_geometry:p")),
}


def _insert(fields, after, spec):
    """Put new fields behind the field called `after` (None: at the end)."""
    at = len(fields) if after is None else [n for n, _, _ in fields].index(after) + 1
    fields[at:at] = _f(spec)


def plain_schema(ntype: int, version: int):
    """Layout of a node type in a file without an embedded schema.

    `version` is the last part of the schema key (12006 for SCH_1200000_12006).  The newer
    layouts come from the schemas that files with an embedded schema describe themselves."""
    if ntype == 176 and version >= 32000:
        return "PART_XMT_BLOCK", _f("n_entries:d index_map_offset:d index_map:p schema_embedding_map:p "
                                    "mesh_offset_data:p entries:p[]")
    if ntype == 204 and version >= 30000:
        return "INTERSECTION_DATA", _f("uv_type:u values:f[]")
    if ntype not in BASE_SCHEMA:
        raise XTError(f"unknown node type {ntype}")
    name, base = BASE_SCHEMA[ntype]
    f = list(base)
    if name == "LIST":
        if version < 13000:
            _insert(f, None, "finger_block:p finger_index:d" + (" notransmit:l" if version >= 9008 else ""))
        elif version > 13006:
            f = _f("node_id:d list_type:u notransmit:l owner:p next:p previous:p list_length:d "
                   "block_length:d finger_index:d finger_block:p list_block:p")
    elif name == "BODY":
        if version < 10000:
            f = [x for x in f if x[0] != "nom_geom_state"]
        if version >= 19000:
            _insert(f, None, "index_map_offset:d index_map:p node_id_index_map:p schema_embedding_map:p")
        if version >= 25000:
            _insert(f, None, "child:p lowest_node_id:d")
        if 26000 <= version < 28000:
            _insert(f, "vertex", "boundary_mesh:p")
        if version >= 28000:
            _insert(f, "point", "mesh:p polyline:p")
            _insert(f, "boundary_point", "boundary_mesh:p boundary_polyline:p")
        if version >= 31000:
            _insert(f, None, "mesh_offset_data:p")
        if version >= 33000:
            _insert(f, "attribute_chains", "lattice:p")
        if version >= 34000:
            _insert(f, "shell", "boundary_lattice:p")
    elif name == "FIN" and version < 11000:
        f = [x for x in f if x[0] != "attributes_groups"]
    elif name == "CURVE_DATA" and version < 11000:
        f = f[:1]
    elif name == "ATTRIB_DEF":
        owners = 13 if version < 11000 else 14 if version < 34000 else 16 if version < 36000 else 17
        f = [(n, t, owners if n == "legal_owners" else k) for n, t, k in f
             if n != "field_names" or version >= 12100]
    elif name == "ASSEMBLY":
        if version >= 28000:
            _insert(f, "point", "mesh:p polyline:p")
        if version >= 31000:
            _insert(f, None, "mesh_offset_data:p")
        if version >= 33000:
            _insert(f, "list", "lattice:p")
    elif name == "REGION":
        if version >= 25000:
            _insert(f, None, "owner:p")
        if version >= 34000:
            _insert(f, "shell", "frame:p")
    elif name == "POINTER_LIS_BLOCK" and version >= 19000:
        _insert(f, "n_entries", "index_map_offset:d")
    elif name == "LIMIT" and version >= 28000:
        _insert(f, "type", "term_use:c")
    elif name == "INTERSECTION" and version >= 30000:
        _insert(f, None, "intersection_data:p")
    elif name == "TRANSFORM" and version >= 33000:
        _insert(f, None, "precision:p")
    return name, f


@dataclass
class Node:
    ntype: int
    tname: str
    index: int
    f: dict = field(default_factory=dict)

    def __getattr__(self, k):
        try:
            return self.__dict__["f"][k]
        except KeyError:
            raise AttributeError(k)

    def __repr__(self):
        return f"<{self.tname}#{self.index}>"


class XTError(Exception):
    pass


class _Stream:
    def __init__(self, s: str):
        self.s = s
        self.i = 0

    def peek(self) -> str:
        return self.s[self.i]

    def char(self) -> str:
        c = self.s[self.i]
        self.i += 1
        if c == "\\":
            e = self.s[self.i]
            self.i += 1
            return {"n": "\r", "r": "\n", "0": "\0", "\\": "\\", "9": " " * 9}.get(e, e)
        return c

    def token(self) -> str:
        j = self.s.index(" ", self.i)
        t = self.s[self.i:j]
        self.i = j + 1
        return t

    def int(self):
        if self.s[self.i] == "?":
            self.i += 1
            return None
        t = self.token()
        try:
            return int(t)
        except ValueError:
            raise XTError(f"expected int at {self.i}: {t!r} ...{self.s[self.i-40:self.i+40]!r}")

    def float(self):
        if self.s[self.i] == "?":
            self.i += 1
            return None
        t = self.token()
        try:
            return float(t)
        except ValueError:
            raise XTError(f"expected float at {self.i}: {t!r} ...{self.s[self.i-40:self.i+40]!r}")

    def logical(self) -> bool:
        c = self.char()
        if c not in "TF":
            raise XTError(f"expected logical at {self.i}: {c!r}")
        return c == "T"

    def short_string(self) -> str:
        n = self.int()
        out = []
        while len("".join(out)) < n:
            out.append(self.char())
        return "".join(out)


def _read_field_desc(st: _Stream):
    name = st.short_string()
    ptr_class = st.int()
    n_elts = st.int()
    if ptr_class:
        t = "p"
    else:
        t = st.short_string()
    xmt = True
    if n_elts == 1:
        xmt = st.logical()
    return (name, t, n_elts, xmt)


class XTFile:
    def __init__(self, path: str):
        raw = open(path, "r", encoding="latin-1").read()
        end = raw.index("**END_OF_HEADER")
        hdr = raw[:end]
        body = raw[raw.index("\n", end) + 1:]
        self.header = hdr
        body = body.replace("\r", "").replace("\n", "")
        st = _Stream(body)
        flag = st.char()
        if flag != "T":
            raise XTError("only text-format XT files are supported (flag %r)" % flag)
        self.modeller = st.short_string()
        self.schema_key = st.short_string()
        parts = self.schema_key.split("_")
        self.embedded = len(parts) >= 4
        self.schema_version = int(parts[2]) if len(parts) > 2 and parts[2].isdigit() else 13006
        if self.embedded:
            self.max_node_types = st.int()
        self.usfld_size = st.int()
        self.schema: dict[int, tuple[str, list]] = {}
        self.nodes: dict[int, Node] = {}
        self._read_nodes(st)

    def _schema_for(self, st: _Stream, ntype: int):
        if ntype in self.schema:
            return self.schema[ntype]
        if not self.embedded:
            name, flds = plain_schema(ntype, self.schema_version)
            self.schema[ntype] = (name, [(n, t, k, True) for n, t, k in flds])
            return self.schema[ntype]
        n = st.int()
        if n == 255:
            if ntype not in BASE_SCHEMA:
                raise XTError(f"node type {ntype} unchanged from base but not in base table")
            name, flds = BASE_SCHEMA[ntype]
            res = (name, [(a, t, k, True) for a, t, k in flds])
        elif st.peek().isdigit():
            # node type not present in base schema: full description
            name = st.short_string()
            _desc = st.short_string()
            res = (name, [_read_field_desc(st) for _ in range(n)])
        else:
            if ntype not in BASE_SCHEMA:
                raise XTError(f"edit sequence for node type {ntype} which is not in base table")
            name, base = BASE_SCHEMA[ntype]
            cur, bi = [], 0
            while True:
                op = st.char()
                if op == "C":
                    a, t, k = base[bi]
                    cur.append((a, t, k, True))
                    bi += 1
                elif op == "D":
                    bi += 1
                elif op in "IA":
                    cur.append(_read_field_desc(st))
                elif op == "Z":
                    break
                else:
                    raise XTError(f"bad schema edit op {op!r} for type {ntype}")
            if bi != len(base):
                raise XTError(f"base schema for {name} ({ntype}) has {len(base)} fields, file edits consumed {bi}")
            if len(cur) != n:
                raise XTError(f"schema edit for {name}: expected {n} fields, got {len(cur)}")
            res = (name, cur)
        self.schema[ntype] = res
        return res

    def _read_value(self, st: _Stream, t: str):
        if t in "dnuwpt":
            return st.int()
        if t == "f":
            return st.float()
        if t == "c":
            return st.char()
        if t == "l":
            return st.logical()
        if t in "vh":
            if st.peek() == "?":
                st.i += 1
                return None
            return (st.float(), st.float(), st.float())
        if t == "i":
            return (st.float(), st.float())
        if t == "b":
            return tuple(st.float() for _ in range(6))
        raise XTError(f"unknown field type {t!r}")

    def _read_nodes(self, st: _Stream):
        while True:
            ntype = st.int()
            if ntype == 1:
                st.int()  # terminating index 0
                break
            name, flds = self._schema_for(st, ntype)
            var_len = None
            if any(k == 1 and x for _, _, k, x in flds):
                var_len = st.int()
            idx = st.int()
            node = Node(ntype, name, idx)
            for fname, t, k, xmt in flds:
                if not xmt:
                    continue
                if k == 0:
                    node.f[fname] = self._read_value(st, t)
                else:
                    cnt = var_len if k == 1 else k
                    if t == "c":
                        node.f[fname] = "".join(st.char() for _ in range(cnt))
                    elif t == "l":
                        node.f[fname] = [st.logical() for _ in range(cnt)]
                    else:
                        node.f[fname] = [self._read_value(st, t) for _ in range(cnt)]
            if self.usfld_size:
                node.f["_user"] = [st.int() for _ in range(self.usfld_size)]
            self.nodes[idx] = node

    def get(self, idx):
        if not idx:
            return None
        return self.nodes.get(idx)


if __name__ == "__main__":
    import sys
    from collections import Counter
    xt = XTFile(sys.argv[1])
    print(xt.modeller, xt.schema_key, "nodes:", len(xt.nodes))
    c = Counter(n.tname for n in xt.nodes.values())
    for k, v in sorted(c.items(), key=lambda kv: -kv[1]):
        print(f"  {k:20s} {v}")
