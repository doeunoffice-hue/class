# 4주차 작업 기록

이번 주에 한 작업을 날짜별로 적어 둡니다.

---

## 2026-12-19 · Vercel CLI 설치

**목표:** Vercel CLI(`vercel` 명령)가 설치되어 있는지 확인하고, 없으면 설치하기

**진행 순서**

1. 확인: `vercel` 명령을 찾을 수 없었습니다. Node.js(v24.21.0)와 npm(11.19.0)은 설치되어 있었습니다.
2. 전역 설치 시도: `npm install -g vercel`
   - 결과: 권한 오류 (`/usr/local/lib`에 쓸 권한 없음)
3. 사용자 폴더에 설치 (관리자 권한 불필요):

   ```bash
   mkdir -p "$HOME/.npm-global" && npm install -g --prefix "$HOME/.npm-global" vercel
   ```

   - 결과: Vercel CLI 69.5.1 설치 완료 (`~/.npm-global/bin/vercel`)
4. 터미널 PATH 등록 (`~/.zshrc`에 한 줄 추가):

   ```bash
   echo 'export PATH="$HOME/.npm-global/bin:$PATH"' >> ~/.zshrc
   ```

5. 확인: 새 zsh 세션에서 `vercel --version` → `69.5.1`
6. 로그인: `vercel login` 실행 → 브라우저에서 승인 → 로그인 완료 (`vercel whoami`로 확인)

**아직 하지 않은 것**

- Vercel 계정 2단계 인증(2FA) 설정 (계정 설정 화면에서 직접 진행)
