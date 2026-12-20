"""PC 카카오톡 채팅방 텍스트 수집 매크로 — 미검증 초안

⚠ 이 파일은 Windows 카카오톡이 없는 환경에서 작성되어 한 번도 실행해 보지 못했습니다.
  창 제목, 단축키, 좌표는 PC 버전 업데이트에 따라 달라질 수 있어 처음에는 반드시 --rooms 한두 개로 눈으로 보며 시험하세요.
⚠ 카카오 이용약관이 자동화 프로그램 사용을 제한할 수 있어 계정 제재 위험이 있습니다. 사용 전에 약관을 확인하세요.

하는 일(읽기만 함, 메시지 전송 없음): 카톡 PC 창 → 채팅방 검색해서 열기 → 대화 영역 전체 복사 → .txt 저장.
저장한 .txt는 kakao_export_import.py 로 대시보드에 넣습니다.
(채팅방마다 카톡의 '대화 내보내기'를 쓰는 편이 더 안전하고 정확합니다.)

준비: pip install pyautogui pyperclip pywinauto
사용: python kakao_pc_macro_DRAFT.py --rooms rooms.txt --out 내보낸폴더
      rooms.txt 는 한 줄에 채팅방 이름 하나.
"""
import argparse
import re
import time
from pathlib import Path

import pyautogui
import pyperclip
from pywinauto import Desktop

pyautogui.FAILSAFE = True   # 마우스를 화면 모서리로 옮기면 즉시 중단
pyautogui.PAUSE = 0.4


def kakao_window():
    wins = Desktop(backend='uia').windows(title='카카오톡')
    if not wins:
        raise SystemExit('카카오톡 메인 창을 찾지 못했습니다. 카카오톡을 열고 로그인해 두세요.')
    return wins[0]


def open_room(main, name):
    main.set_focus()
    time.sleep(0.5)
    pyautogui.hotkey('ctrl', 'f')            # 검색창 (버전에 따라 다를 수 있음)
    time.sleep(0.4)
    pyperclip.copy(name)
    pyautogui.hotkey('ctrl', 'v')
    time.sleep(1.0)
    pyautogui.press('down')
    pyautogui.press('enter')                 # 첫 검색 결과 열기
    time.sleep(1.5)


def copy_chat():
    # 열린 채팅 창이 맨 앞이라고 가정. 대화 영역을 클릭해 전체 선택 후 복사.
    w, h = pyautogui.size()
    pyautogui.click(w // 2, h // 2 - 80)     # ⚠ 좌표는 화면에 맞게 조정 필요
    pyperclip.copy('')
    pyautogui.hotkey('ctrl', 'a')
    pyautogui.hotkey('ctrl', 'c')
    time.sleep(0.4)
    text = pyperclip.paste()
    pyautogui.press('esc')
    return text


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--rooms', required=True)
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    main_win = kakao_window()
    for name in [x.strip() for x in Path(a.rooms).read_text(encoding='utf-8').splitlines() if x.strip()]:
        open_room(main_win, name)
        text = copy_chat()
        if not text.strip():
            print('복사된 내용 없음:', name)
            continue
        safe = re.sub(r'[\\/:*?"<>|]', '_', name)
        (out / f'{safe}.txt').write_text(f'{name} 님과 카카오톡 대화\n\n' + text, encoding='utf-8')
        print('저장:', name)
        time.sleep(1.0)


if __name__ == '__main__':
    main()
