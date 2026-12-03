# 공통수학2 명제·함수 복습 사이트 (GitHub + Netlify 저장소 버전)

구글 시트 없이, Netlify 안의 저장소(Netlify Blobs)에 학생 제출을 저장합니다.
GitHub에 올린 파일을 Netlify가 자동으로 배포하고, 저장 기능(서버 함수)도 함께 켜집니다.

## 파일 구성
| 파일 | 역할 |
|---|---|
| index.html | 학생용 복습 사이트 (각 페이지 맨 아래 ‘선생님께 제출’) |
| admin.html | 선생님용 관리 화면 (사이트주소/admin.html) |
| config.js | 제출·조회 주소 (/api/submit, /api/results) — 고칠 필요 없음 |
| netlify/functions/submit.mjs | 학생 제출을 저장하는 서버 함수 |
| netlify/functions/results.mjs | 관리자 키로 제출을 조회하는 서버 함수 |
| netlify/functions/draft.mjs | 학번+비밀번호로 임시 저장·불러오기 |
| netlify/functions/pins.mjs | 학생 비밀번호(난수 3자리) 만들기·관리 (관리자 전용) |
| netlify.toml, package.json | Netlify 배포 설정 |

## 처음 설정 (한 번만)
1. **GitHub 저장소 만들기**: github.com → New repository → 이름 입력 → **Private** 선택 → Create
2. **파일 올리기**: 저장소 화면의 *uploading an existing file* → 압축을 푼 폴더 안의 파일과 `netlify` 폴더를 모두 끌어다 놓기 → Commit changes
3. **Netlify와 연결**
   - 기존 사이트 주소(QR)를 그대로 쓰려면: Netlify 기존 사이트 → Site configuration → Build & deploy → **Link repository** → GitHub → 방금 만든 저장소
   - 새로 만들려면: Add new site → Import an existing project → GitHub → 저장소 선택
   - 빌드 설정은 비워 두고(Build command 없음, Publish directory `.`) Deploy
4. **관리자 키 설정**: Site configuration → Environment variables → Add a variable → Key `ADMIN_KEY`, Value 선생님만 아는 비밀번호 → 저장 후 Deploys → **Trigger deploy**
5. **학생 비밀번호 만들기**: `사이트주소/admin.html` → 관리자 키 → ‘학생 비밀번호 관리’에서 학번 범위로 만들고 인쇄해 나눠 주기
6. **확인**: 학생 사이트에서 학번·이름·비밀번호를 넣고 ‘선생님께 제출’ → `사이트주소/admin.html` 에서 관리자 키 입력 → 불러오기

## 이후 수정
- GitHub 저장소에서 파일을 고치거나 새로 올리면 Netlify가 1~2분 안에 자동으로 다시 배포합니다.
- 제출 기록은 배포를 다시 해도 지워지지 않습니다. (Netlify 사이트를 삭제하면 함께 삭제됨)

## 주의
- 드래그 앤 드롭 배포로는 서버 함수가 켜지지 않습니다. 반드시 GitHub 연결로 배포하세요.
- 학생 이름이 저장되므로 저장소는 Private로, 관리자 키와 admin.html 주소는 학생에게 알리지 마세요.
