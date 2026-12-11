"""웹 워커가 부르는 입구. 화면 쪽은 이 파일의 run()과 preview()만 알면 됩니다.

run()은 예외를 던지지 않고 항상 JSON 문자열을 돌려줍니다.
  성공: {"ok": true, "valid": bool, "parts": [{name, faceCount, valid, volumeMm3}]}
  실패: {"ok": false, "code": "...", "detail": "..."}
코드 목록은 src/converter/types.ts의 ConvertErrorCode와 맞춰야 합니다.

preview()는 run()이 성공한 다음에 부릅니다. 실패해도 변환 결과에는 영향이 없습니다.
"""
from __future__ import annotations

import json

from xt2step import ConversionError, convert, quiet_occ
from xt_parser import XTError

quiet_occ()
_written = []  # 방금 STEP으로 쓴 문서. preview("before")가 한 번 쓰고 비운다


def _fail(code, detail=""):
    return json.dumps({"ok": False, "code": code, "detail": str(detail)}, ensure_ascii=False)


def run(src, dst, on_stage):
    with open(src, "rb") as fh:
        head = fh.read(65536)
    if b"**END_OF_HEADER" not in head or b"\0" in head:
        return _fail("NOT_X_T")

    def log(line):
        if line.startswith("read "):
            on_stage("building")
        elif "intersection curves" in line:
            on_stage("writing")

    parts = []
    _written.clear()
    on_stage("reading")
    try:
        valid = convert(src, dst, log=log, report=parts, keep=_written)
    except ConversionError as e:
        return _fail("UNSUPPORTED", e)
    except (XTError, ValueError, IndexError, KeyError, AttributeError, TypeError) as e:
        return _fail("DAMAGED", f"{type(e).__name__}: {e}")
    except Exception as e:  # Open CASCADE 내부 오류
        return _fail("CRASHED", f"{type(e).__name__}: {e}")
    return json.dumps({"ok": True, "valid": bool(valid), "parts": parts}, ensure_ascii=False)


def preview(side, step, dst):
    """side("before" 또는 "after")의 모양을 GLB로 dst에 씁니다. 성공하면 빈 문자열, 실패하면 이유."""
    try:
        import preview as pv  # 변환을 시작하는 시간이 늘지 않게 여기서 불러온다
        pv.write_glb(_written.pop() if side == "before" else pv.read_step(step), dst)
    except Exception as e:
        return f"{type(e).__name__}: {e}"
    return ""
