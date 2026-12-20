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
