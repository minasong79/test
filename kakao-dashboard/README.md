# 카카오 채널 응대 현황 대시보드

웹훅으로 들어온 메시지를 저장하고, 거래처별 답변 대기·응대 중·마무리를 보여 줍니다.

```bash
DASH_USER=admin DASH_PASS=비밀번호 WEBHOOK_KEY=긴임의문자열 node server/server.js
```

- 대시보드: `http://서버:3000/` (Basic 인증)
- 메시지 수신: `POST /webhook/kakao?key=WEBHOOK_KEY`
- 웹훅 본문 해석은 `server/adapter.js`. 필드명은 가정이므로 실제 제휴사 문서에 맞게 고쳐야 합니다.
- 서버 없이 `index.html`만 열면 샘플 데이터로 동작합니다.
- 데이터는 `server/data.json`(git 제외)에 저장됩니다. 대화에는 거래처 정보가 있으니 HTTPS 뒤에 두세요.

## 채팅방 목록 스냅샷 / CSV 입력

관리자센터 화면을 읽어 온 목록이나 CSV를 넣는 경로입니다. 마지막 메시지가 저장된 것과 다를 때만 새 메시지로 추가합니다.

- `POST /ingest/snapshot?key=WEBHOOK_KEY` (자동화용) 또는 `POST /api/snapshot` (로그인 필요)
- 본문: `{"rooms":[{"name":"거래처","lastText":"마지막 메시지","lastTs":"14:30","lastFrom":"고객|직원","unread":1,"staff":"","tag":"","type":""}]}`
- `lastFrom`이 없으면 `unread`가 1 이상일 때 고객 메시지로 봅니다.
- 대시보드(서버 연결 상태)의 "CSV 가져오기" 버튼: 첫 줄 열 이름은 `거래처, 마지막메시지, 시각, 발신자, 안읽음, 담당자, 업무, 구분` (앞 둘만 필수).

## PC 카카오톡 대화 가져오기

1. 카톡 PC의 채팅방 메뉴에서 "대화 내보내기"로 .txt를 저장합니다(채팅방마다 한 파일, 한 폴더에 모음).
2. `python3 tools/kakao_export_import.py 폴더 --me "직원이름1,직원이름2" --server http://서버:3000 --key WEBHOOK_KEY`
   (`--dry-run`이면 서버로 보내지 않고 읽은 결과만 보여 줍니다.) 같은 파일을 다시 보내도 중복되지 않습니다.
3. `tools/kakao_pc_macro_DRAFT.py`는 화면 자동 조작 초안이며 **실행해 본 적 없는 미검증 코드**입니다.
