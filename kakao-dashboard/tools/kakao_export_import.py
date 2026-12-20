#!/usr/bin/env python3
"""카카오톡 '대화 내보내기' 텍스트 파일(.txt)을 읽어 대시보드 서버로 보낸다.

사용 예:
  python3 kakao_export_import.py 내보낸폴더 --me "김세무,이직원" --dry-run
  python3 kakao_export_import.py 내보낸폴더 --me "김세무,이직원" \
      --server http://localhost:3000 --key WEBHOOK_KEY

--me : 우리 사무실 직원의 카톡 표시 이름(쉼표로 여러 명). 이 이름이 보낸 메시지는 '직원', 나머지는 '고객'.
폴더 안의 .txt 파일 하나가 채팅방 하나입니다. 같은 파일을 다시 보내도 중복되지 않습니다.
"""
import argparse
import json
import re
import sys
import urllib.request
from datetime import datetime
from pathlib import Path

# PC 형식:  [이름] [오전 9:10] 내용
RE_PC = re.compile(r'^\[(?P<name>.+?)\] \[(?P<ap>오전|오후) (?P<h>\d{1,2}):(?P<m>\d{2})\] ?(?P<text>.*)$')
# PC 날짜 구분선:  --------------- 2026년 12월 20일 토요일 ---------------
RE_PC_DATE = re.compile(r'^-{3,} (?P<y>\d{4})년 (?P<mo>\d{1,2})월 (?P<d>\d{1,2})일.* -{3,}$')
# 모바일 형식:  2026. 12. 20. 오전 9:10, 이름 : 내용   /   2026년 12월 20일 오전 9:10, 이름 : 내용
RE_MOBILE = re.compile(
    r'^(?P<y>\d{4})(?:\. |년 )(?P<mo>\d{1,2})(?:\. |월 )(?P<d>\d{1,2})(?:\.|일) '
    r'(?P<ap>오전|오후) (?P<h>\d{1,2}):(?P<m>\d{2}), (?P<name>.+?) : (?P<text>.*)$')
RE_TITLE = re.compile(r'^(?P<room>.+?)(?:\s*님과의?)?\s*카카오톡 대화\s*$')


def to_ms(y, mo, d, ap, h, m):
    h = int(h) % 12 + (12 if ap == '오후' else 0)
    return int(datetime(int(y), int(mo), int(d), h, int(m)).timestamp() * 1000)


def parse(text, me):
    lines = text.replace('\ufeff', '').splitlines()
    room = None
    for ln in lines[:5]:
        t = RE_TITLE.match(ln.strip())
        if t:
            room = t.group('room').strip()
            break
    msgs, cur_date = [], None
    for ln in lines:
        ln = ln.rstrip('\n')
        dm = RE_PC_DATE.match(ln.strip())
        if dm:
            cur_date = (dm['y'], dm['mo'], dm['d'])
            continue
        mm = RE_MOBILE.match(ln)
        if mm:
            ts, name, body = to_ms(mm['y'], mm['mo'], mm['d'], mm['ap'], mm['h'], mm['m']), mm['name'], mm['text']
        else:
            pm = RE_PC.match(ln)
            if pm and cur_date:
                ts, name, body = to_ms(*cur_date, pm['ap'], pm['h'], pm['m']), pm['name'], pm['text']
            else:
                if msgs and ln.strip() and not ln.startswith(('저장한 날짜', '---')) and not RE_TITLE.match(ln.strip()):
                    msgs[-1]['text'] += '\n' + ln  # 여러 줄 메시지의 이어지는 줄
                continue
        msgs.append({'from': 's' if name in me else 'c', 'text': body, 'ts': ts})
    return room, msgs


def room_name_from_file(p: Path):
    n = p.stem
    n = re.sub(r'^(KakaoTalk_Chat_|KakaoTalk_|카카오톡 대화 - |카카오톡 대화_)', '', n)
    n = re.sub(r'(_\d{4}-\d{2}-\d{2}.*|\s*님과 카카오톡 대화)$', '', n)
    return n.strip() or p.stem


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('path', help='내보낸 .txt 파일 또는 폴더')
    ap.add_argument('--me', required=True, help='우리 직원 표시 이름, 쉼표 구분')
    ap.add_argument('--server', help='예: http://localhost:3000')
    ap.add_argument('--key', help='서버의 WEBHOOK_KEY')
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--keep', type=int, default=30, help='채팅방마다 보낼 최근 메시지 수')
    a = ap.parse_args()
    me = {x.strip() for x in a.me.split(',') if x.strip()}
    root = Path(a.path)
    files = sorted(root.glob('*.txt')) if root.is_dir() else [root]
    rooms = []
    for f in files:
        room, msgs = parse(f.read_text(encoding='utf-8', errors='replace'), me)
        if not msgs:
            print(f'건너뜀(메시지 없음): {f.name}', file=sys.stderr)
            continue
        msgs = msgs[-a.keep:]
        last = msgs[-1]
        rooms.append({'name': room or room_name_from_file(f), 'lastText': last['text'], 'lastTs': last['ts'],
                      'lastFrom': last['from'], 'msgs': msgs})
    print(f'{len(rooms)}개 채팅방 읽음')
    if a.dry_run or not a.server:
        for r in rooms:
            print(f"- {r['name']}: 마지막 {'직원' if r['lastFrom']=='s' else '고객'} · {r['lastText'][:30]}")
        return
    req = urllib.request.Request(f"{a.server.rstrip('/')}/ingest/snapshot?key={a.key}",
                                 data=json.dumps({'rooms': rooms}).encode(), method='POST')
    print(urllib.request.urlopen(req).read().decode())


if __name__ == '__main__':
    main()
