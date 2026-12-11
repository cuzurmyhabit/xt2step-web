"""개발용 샘플 x_t를 만듭니다. 실제 도면을 쓰지 않고 손으로 짠 형상입니다.

실행:  python3 converter/tools/make_samples.py   (추가 설치 없음)

sample-assembly.x_t     구멍 뚫린 블록 + 핀. 정답 부피를 알고 있어 변환기 검증에도 씁니다.
sample-rounded.x_t      구버전(V12) 형식으로 쓴, 모서리 하나를 둥글린 블록. 변환기 검증용.
sample-unsupported.x_t  지원하지 않는 곡면(PE_SURF)이 든 파일. UNSUPPORTED 오류 화면용.
sample-damaged.x_t      중간에서 잘린 파일. DAMAGED 오류 화면용.

이 변환기의 시험용이며, 다른 CAD에서 열리는지는 보장하지 않습니다.
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "converter"))
from xt_parser import BASE_SCHEMA, plain_schema  # noqa: E402

TYPE = {name: t for t, (name, _) in BASE_SCHEMA.items()}
MM = 0.001  # x_t는 미터 단위


class File:
    def __init__(self, schema="SCH_1300000_13006"):
        self.schema = schema
        self.nodes = []  # (type name, fields); 번호는 1부터

    def add(self, tname, **f):
        self.nodes.append((tname, f))
        return len(self.nodes)

    def set(self, idx, **f):
        self.nodes[idx - 1][1].update(f)

    @staticmethod
    def _value(t, v):
        if t in "dnup":
            return f"{v or 0} "
        if v is None:
            return "?"
        if t == "f":
            return f"{v:.17g} "
        if t == "v":
            return "".join(f"{x:.17g} " for x in v)
        if t == "l":
            return "T" if v else "F"
        return v  # c

    def text(self):
        out = ["T"] + [f"{len(s)} {s}" for s in (": xt2step sample file", self.schema)] + ["0 "]
        for i, (tname, f) in enumerate(self.nodes, 1):
            t = TYPE[tname]
            fields = plain_schema(t, int(self.schema.split("_")[2]))[1]
            unknown = set(f) - {n for n, _, _ in fields}
            assert not unknown, (tname, unknown)
            out.append(f"{t} ")
            for n, ft, k in fields:
                if k == 1:
                    out.append(f"{len(f[n])} ")
            out.append(f"{i} ")
            for n, ft, k in fields:
                v = f.get(n)
                if k == 0:
                    out.append(self._value(ft, v))
                else:
                    blank = {"l": False}.get(ft, 0)
                    out.extend(self._value(ft, x) for x in (v if v is not None else [blank] * k))
        out.append("1 0 ")
        body = "".join(out)
        lines = [body[i:i + 80] for i in range(0, len(body), 80)]
        return ("**ABCDEFGHIJKLMNOPQRSTUVWXYZ\n**PART1;\nAPPL=xt2step sample;\nFORMAT=text;\n"
                "**PART2;\n**PART3;\n**END_OF_HEADER" + "*" * 40 + "\n" + "\n".join(lines) + "\n")


def chain(x, ids):
    for a, b in zip(ids, ids[1:]):
        x.set(a, next=b)


class Body:
    """평면/원통 면으로 된 솔리드 하나. 면은 바깥에서 볼 때 핀의 왼쪽에 놓입니다."""

    def __init__(self, x, idx, defs):
        self.x, self.idx, self.defs = x, idx, defs
        self.solid = x.add("REGION", body=idx, type="S")
        self.void = x.add("REGION", body=idx, type="V", next=self.solid)
        self.shell = x.add("SHELL", body=idx, region=self.solid)
        x.set(self.solid, shell=self.shell)
        x.set(idx, region=self.void, shell=self.shell, body_type=1, res_size=1000.0, res_linear=1e-8)
        self.faces = []
        self.edge_fins = {}

    def attribute(self, owner, which, values):
        fld = self.x.add("CHAR_VALUES" if isinstance(values, str) else "REAL_VALUES", values=values)
        a = self.x.add("ATTRIBUTE", definition=self.defs[which], owner=owner, fields=[fld])
        self.x.set(owner, attributes_groups=a)

    def vertex(self, p):
        pt = self.x.add("POINT", pvec=[c * MM for c in p])
        return self.x.add("VERTEX", point=pt)

    def line(self, p, q):
        d = [b - a for a, b in zip(p, q)]
        n = sum(c * c for c in d) ** 0.5
        return self.x.add("LINE", sense="+", pvec=[c * MM for c in p], direction=[c / n for c in d])

    def circle(self, c, r):
        return self.x.add("CIRCLE", sense="+", centre=[v * MM for v in c], normal=[0, 0, 1], x_axis=[1, 0, 0],
                          radius=r * MM)

    def plane(self, p, n, xa):
        return self.x.add("PLANE", sense="+", pvec=[c * MM for c in p], normal=n, x_axis=xa)

    def cylinder(self, p, r):
        return self.x.add("CYLINDER", sense="+", pvec=[c * MM for c in p], axis=[0, 0, 1], radius=r * MM,
                          x_axis=[1, 0, 0])

    def face(self, surface, loops, sense="+", colour=None):
        """loops: [[(edge, '+'|'-', end vertex or None), ...], ...]"""
        x = self.x
        fa = x.add("FACE", surface=surface, sense=sense, shell=self.shell)
        ids = []
        for loop in loops:
            lp = x.add("LOOP", face=fa)
            fins = []
            for edge, s, vx in loop:
                fin = x.add("FIN", loop=lp, edge=edge, sense=s, vertex=vx)
                fins.append(fin)
                self.edge_fins.setdefault(edge, {})[s] = fin
            for a, b in zip(fins, fins[1:] + fins[:1]):
                x.set(a, forward=b)
                x.set(b, backward=a)
            x.set(lp, fin=fins[0])
            ids.append(lp)
        chain(x, ids)
        x.set(fa, loop=ids[0])
        if colour:
            self.attribute(fa, "SDL/TYSA_COLOUR", colour)
        self.faces.append(fa)

    def finish(self):
        for edge, f in self.edge_fins.items():
            assert set(f) == {"+", "-"}, "모든 모서리는 면 두 개와 만나야 합니다"
            self.x.set(edge, fin=f["+"])
            self.x.set(f["+"], other=f["-"])
            self.x.set(f["-"], other=f["+"])
        chain(self.x, self.faces)
        self.x.set(self.shell, face=self.faces[0])


def block_with_hole(x, idx, defs, size, r, colour):
    """원점이 바닥 중심인 블록, 가운데에 관통 구멍."""
    b = Body(x, idx, defs)
    b.attribute(idx, "SDL/TYSA_NAME", "BLOCK")
    (w, d, h) = size
    P = [(sx * w / 2, sy * d / 2, z) for z in (0, h) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    V = [b.vertex(p) for p in P]
    E = {}

    def fin(i, j):
        if (i, j) in E:
            return (E[i, j], "+", V[j])
        if (j, i) in E:
            return (E[j, i], "-", V[j])
        E[i, j] = x.add("EDGE", curve=b.line(P[i], P[j]))
        return (E[i, j], "+", V[j])

    def quad(*q):
        return [fin(a, c) for a, c in zip(q, q[1:] + q[:1])]

    top, bottom = (x.add("EDGE", curve=b.circle((0, 0, z), r)) for z in (h, 0))
    b.face(b.plane((0, 0, h), [0, 0, 1], [1, 0, 0]), [quad(4, 5, 6, 7), [(top, "-", None)]], colour=colour)
    b.face(b.plane((0, 0, 0), [0, 0, -1], [1, 0, 0]), [quad(0, 3, 2, 1), [(bottom, "+", None)]], colour=colour)
    b.face(b.plane((0, -d / 2, 0), [0, -1, 0], [1, 0, 0]), [quad(0, 1, 5, 4)], colour=colour)
    b.face(b.plane((w / 2, 0, 0), [1, 0, 0], [0, 1, 0]), [quad(1, 2, 6, 5)], colour=colour)
    b.face(b.plane((0, d / 2, 0), [0, 1, 0], [1, 0, 0]), [quad(2, 3, 7, 6)], colour=colour)
    b.face(b.plane((-w / 2, 0, 0), [-1, 0, 0], [0, 1, 0]), [quad(3, 0, 4, 7)], colour=colour)
    b.face(b.cylinder((0, 0, 0), r), [[(top, "+", None)], [(bottom, "-", None)]], sense="-", colour=colour)
    b.finish()


def pin(x, idx, defs, r, h, colour):
    b = Body(x, idx, defs)
    b.attribute(idx, "SDL/TYSA_NAME", "PIN")
    top, bottom = (x.add("EDGE", curve=b.circle((0, 0, z), r)) for z in (h, 0))
    b.face(b.plane((0, 0, h), [0, 0, 1], [1, 0, 0]), [[(top, "+", None)]], colour=colour)
    b.face(b.plane((0, 0, 0), [0, 0, -1], [1, 0, 0]), [[(bottom, "-", None)]], colour=colour)
    b.face(b.cylinder((0, 0, 0), r), [[(top, "-", None)], [(bottom, "+", None)]], colour=colour)
    b.finish()


def rounded_block(x, idx, defs, size, r, colour):
    """한 모서리를 반지름 r인 공을 굴려 둥글린 블록 (BLENDED_EDGE)."""
    b = Body(x, idx, defs)
    b.attribute(idx, "SDL/TYSA_NAME", "ROUNDED")
    (w, d, h) = size
    foot = [(0, 0), (w, 0), (w, d - r), (w - r, d), (0, d)]
    n = len(foot)
    P = [(u, v, z) for z in (0, h) for u, v in foot]
    V = [b.vertex(p) for p in P]

    def edge(i, j):
        if i % n == 2 and j % n == 3:
            return x.add("EDGE", curve=b.circle((w - r, d - r, P[i][2]), r))
        return x.add("EDGE", curve=b.line(P[i], P[j]))

    low = [edge(i, (i + 1) % n) for i in range(n)]
    high = [edge(n + i, n + (i + 1) % n) for i in range(n)]
    up = [edge(i, n + i) for i in range(n)]
    b.face(b.plane((0, 0, h), [0, 0, 1], [1, 0, 0]),
           [[(high[i], "+", V[n + (i + 1) % n]) for i in range(n)]], colour=colour)
    b.face(b.plane((0, 0, 0), [0, 0, -1], [1, 0, 0]), [[(low[i], "-", V[i]) for i in reversed(range(n))]],
           colour=colour)
    normals = {0: [0, -1, 0], 1: [1, 0, 0], 3: [0, 1, 0], 4: [-1, 0, 0]}
    planes = {i: b.plane(P[i], m, [0, 0, 1]) for i, m in normals.items()}
    ball = x.add("BLENDED_EDGE", sense="+", blend_type="R", surface=[planes[1], planes[3]],
                 spine=b.line((w - r, d - r, 0), (w - r, d - r, h)), range=[-r * MM, -r * MM],
                 thumb_weight=[1.0, 1.0])
    for i in range(n):
        j = (i + 1) % n
        loop = [(low[i], "+", V[j]), (up[j], "+", V[n + j]), (high[i], "-", V[n + i]), (up[i], "-", V[i])]
        b.face(planes.get(i, ball), [loop], sense="+" if i in planes else "-", colour=colour)
    b.finish()


def attrib_defs(x):
    out = {}
    for name in ("SDL/TYSA_NAME", "SDL/TYSA_COLOUR"):
        out[name] = x.add("ATTRIB_DEF", identifier=x.add("ATT_DEF_ID", string=name), fields=[1])
    return out


def assembly():
    x = File()
    root = x.add("ASSEMBLY")  # 첫 노드가 루트
    defs = attrib_defs(x)
    parts = [x.add("BODY"), x.add("BODY")]
    block_with_hole(x, parts[0], defs, (40, 30, 10), 5, [0.35, 0.55, 0.75])
    pin(x, parts[1], defs, 4, 25, [0.95, 0.55, 0.15])
    tr = x.add("TRANSFORM", rotation_matrix=[1.0, 0, 0, 0, 1.0, 0, 0, 0, 1.0], translation_vector=[0, 0, -5 * MM],
               scale=1.0)
    inst = [x.add("INSTANCE", part=parts[0], assembly=root), x.add("INSTANCE", part=parts[1], assembly=root,
                                                                 transform=tr)]
    x.set(inst[0], next_in_part=inst[1])
    x.set(root, sub_instance=inst[0])
    return x.text()


def rounded():
    x = File("SCH_1200000_12006")
    root = x.add("BODY")
    rounded_block(x, root, attrib_defs(x), (40, 30, 10), 6, [0.35, 0.55, 0.75])
    return x.text()


def unsupported():
    x = File()
    root = x.add("BODY")
    defs = attrib_defs(x)
    pin(x, root, defs, 4, 25, [0.95, 0.55, 0.15])
    cyl = next(i for i, (t, _) in enumerate(x.nodes, 1) if t == "CYLINDER")
    foreign = x.add("PE_SURF", sense="+", type="E", internal_geom=[0])
    for t, f in x.nodes:
        if t == "FACE" and f["surface"] == cyl:
            f["surface"] = foreign
    return x.text()


if __name__ == "__main__":
    out = ROOT / "samples"
    out.mkdir(exist_ok=True)
    good = assembly()
    for name, text in (("sample-assembly.x_t", good), ("sample-rounded.x_t", rounded()),
                       ("sample-unsupported.x_t", unsupported()), ("sample-damaged.x_t", good[:len(good) // 2])):
        (out / name).write_bytes(text.encode("latin-1"))
        print(name, len(text), "bytes")
