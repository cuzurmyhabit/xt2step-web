"""웹 워커가 부르는 입구. 화면 쪽은 이 파일의 run()만 알면 됩니다.

run()은 예외를 던지지 않고 항상 JSON 문자열을 돌려줍니다.
  성공: {"ok": true, "valid": bool, "parts": [{name, faceCount, valid, volumeMm3}]}
  실패: {"ok": false, "code": "...", "detail": "..."}
코드 목록은 src/converter/types.ts의 ConvertErrorCode와 맞춰야 합니다.
"""
from __future__ import annotations

import json

from xt2step import ConversionError, convert, quiet_occ
from xt_parser import XTError

quiet_occ()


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
    on_stage("reading")
    try:
        valid = convert(src, dst, log=log, report=parts)
    except ConversionError as e:
        return _fail("UNSUPPORTED", e)
    except (XTError, ValueError, IndexError, KeyError, AttributeError, TypeError) as e:
        return _fail("DAMAGED", f"{type(e).__name__}: {e}")
    except Exception as e:  # Open CASCADE 내부 오류
        return _fail("CRASHED", f"{type(e).__name__}: {e}")
    return json.dumps({"ok": True, "valid": bool(valid), "parts": parts}, ensure_ascii=False)
