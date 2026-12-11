"""미리 보기용 3D 파일(GLB)을 만듭니다. 변환 결과(STEP)에는 영향을 주지 않습니다.

  before: x_t에서 읽어 STEP으로 쓰기 직전의 모양
  after : 저장된 STEP 파일을 처음부터 다시 읽은 모양
둘을 나란히 보여 주면 STEP으로 옮기면서 달라진 것이 있는지 눈으로 볼 수 있습니다.
"""
from __future__ import annotations

from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.collections import (
    DataMap_TCollection_AsciiString_TCollection_AsciiString as Params,
    IndexedDataMap_TCollection_AsciiString_TCollection_AsciiString as FileInfo,
    Sequence_TDF_Label,
)
from OCP.DE import DE_ShapeFixParameters
from OCP.IFSelect import IFSelect_RetDone
from OCP.Message import Message_ProgressRange
from OCP.RWGltf import RWGltf_CafWriter
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TCollection import TCollection_AsciiString
from OCP.XCAFDoc import XCAFDoc_DocumentTool

from xt2step import new_document

DETAIL = 1 / 800  # 곡면을 삼각형으로 나눌 때 허용하는 오차. 전체 크기에 대한 비율
ANGLE = 0.4


def write_glb(doc, path):
    """문서 안의 모든 모양을 삼각형으로 나눠 GLB로 씁니다. 같은 색 면은 하나로 합칩니다."""
    st = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    labels = Sequence_TDF_Label()
    st.GetFreeShapes(labels)
    shapes = [st.GetShape_s(labels.Value(i)) for i in range(1, labels.Length() + 1)]
    box = Bnd_Box()
    for s in shapes:
        BRepBndLib.AddClose_s(s, box)
    if box.IsVoid():
        raise ValueError("nothing to show")
    size = box.CornerMin().Distance(box.CornerMax())
    for s in shapes:
        BRepMesh_IncrementalMesh(s, size * DETAIL, False, ANGLE, False)
    w = RWGltf_CafWriter(TCollection_AsciiString(path), True)
    w.SetMergeFaces(True)
    if not w.Perform(doc, FileInfo(), Message_ProgressRange()):
        raise ValueError("GLB write failed")


def read_step(path):
    doc = new_document()
    r = STEPCAFControl_Reader()
    r.SetColorMode(True)
    r.SetNameMode(False)
    if r.ReadFile(path) != IFSelect_RetDone:
        raise ValueError("STEP read failed")
    # 껍질 방향을 다시 계산하는 단계만 끕니다. 파일에 이미 적힌 값이고, 이것 하나가 읽는 시간의 대부분입니다.
    r.SetShapeFixParameters(DE_ShapeFixParameters())  # 기본값을 채운 뒤
    params = Params(r.GetShapeFixParameters())
    key = TCollection_AsciiString("FixShape.FixShellOrientationMode")
    params.UnBind(key)
    params.Bind(key, TCollection_AsciiString("0"))
    r.SetShapeFixParameters(params)
    if not r.Transfer(doc):
        raise ValueError("STEP read failed")
    return doc
