# MediBridge Phase 2I — macOS Terminal Commands (GitHub Handoff)

- **Task:** `2I — Regression Fixtures and Testing`
- **ZIP Package:** `MediBridge_Phase2_2I_Regression_Fixtures_v1.zip`
- **Target Branch:** `gemini/phase-2i-tests`
- **Default Project Location:** `~/Projects/MediBridge`

Run each block in order in **macOS Terminal**. No command below uses `--force`, `reset --hard`, `clean -fd`, or blind overwrites of shared files.

---

## A. Verify Environment

```bash
cd ~/Projects/MediBridge
pwd
git status
git branch --show-current
git fetch origin
git log -n 3 --oneline origin/main
```

Confirm that `git status` shows a clean working tree before continuing.

---

## B. Extract ZIP Safely

```bash
ls -lh ~/Downloads/MediBridge_Phase2_2I_Regression_Fixtures_v1.zip
mkdir -p ~/Downloads/medibridge-phase2i-staging
unzip -q -o ~/Downloads/MediBridge_Phase2_2I_Regression_Fixtures_v1.zip -d ~/Downloads/medibridge-phase2i-staging
find ~/Downloads/medibridge-phase2i-staging/MediBridge_Phase2_2I_Regression_Fixtures -type f | sort
cat ~/Downloads/medibridge-phase2i-staging/MediBridge_Phase2_2I_Regression_Fixtures/docs/FILE_MANIFEST.md
```

---

## C. Prepare the Git Branch

Create the new branch `gemini/phase-2i-tests` from the latest `origin/main` (or your Phase 2 integration base if different):

```bash
cd ~/Projects/MediBridge
git checkout -b gemini/phase-2i-tests origin/main
git branch --show-current
```

---

## D. Integrate Files Safely (Zero Blind Overwrites)

### 1. Copy new Phase 2I fixture files (new directory — zero existing files overwritten)

```bash
mkdir -p ~/Projects/MediBridge/tests/fixtures/core-algorithms
cp -n ~/Downloads/medibridge-phase2i-staging/MediBridge_Phase2_2I_Regression_Fixtures/tests/fixtures/core-algorithms/*.ts \
  ~/Projects/MediBridge/tests/fixtures/core-algorithms/
ls -la ~/Projects/MediBridge/tests/fixtures/core-algorithms/
```

### 2. Copy Phase 2I handoff docs into `docs/phase-2i/` (protects existing `docs/ARCHITECTURE.md` and root `README.md`)

> **Important:** `docs/ARCHITECTURE.md` and `README.md` already exist in MediBridge. Copying Phase 2I handoff docs into `docs/phase-2i/` prevents overwriting any existing Phase 0A/1 files.

```bash
mkdir -p ~/Projects/MediBridge/docs/phase-2i
for f in IMPLEMENTATION.md ARCHITECTURE.md DEPENDENCIES.md FILE_MANIFEST.md TEST_REPORT.md INTEGRATION_GUIDE.md ASSUMPTIONS_AND_GAPS.md TERMINAL_COMMANDS.md; do
  cp -n ~/Downloads/medibridge-phase2i-staging/MediBridge_Phase2_2I_Regression_Fixtures/docs/"$f" \
    ~/Projects/MediBridge/docs/phase-2i/"$f"
done
cp -n ~/Downloads/medibridge-phase2i-staging/MediBridge_Phase2_2I_Regression_Fixtures/README.md \
  ~/Projects/MediBridge/docs/phase-2i/README.md
ls -la ~/Projects/MediBridge/docs/phase-2i/
```

### 3. Deliberately review and update existing `docs/TEST_PLAN.md`

First inspect the current end of `docs/TEST_PLAN.md` and view the exact unified diff (this only appends Section 9 and leaves Sections 1–8 intact):

```bash
tail -n 20 ~/Projects/MediBridge/docs/TEST_PLAN.md
diff -u ~/Projects/MediBridge/docs/TEST_PLAN.md \
  ~/Downloads/medibridge-phase2i-staging/MediBridge_Phase2_2I_Regression_Fixtures/docs/TEST_PLAN.md
```

Only **after** verifying that the diff solely adds Section 9 (and does not delete or overwrite any lines from another Phase 2 branch), apply the update:

```bash
cp ~/Downloads/medibridge-phase2i-staging/MediBridge_Phase2_2I_Regression_Fixtures/docs/TEST_PLAN.md \
  ~/Projects/MediBridge/docs/TEST_PLAN.md
```

---

## E. Install Dependencies

**No new dependencies are required.** `package.json` and `package-lock.json` are unchanged. Only verify that your local `node_modules` already exists:

```bash
cd ~/Projects/MediBridge
ls -d node_modules
```

*(If `node_modules` is missing in a fresh clone, run `npm ci` once.)*

---

## F. Run Tests, Typecheck, Lint, and Build

```bash
cd ~/Projects/MediBridge
npm run test -- tests/fixtures/core-algorithms/core-algorithm-fixtures.test.ts
npm run test
npm run typecheck
npm run lint
npm run build
```

Verify that every command exits with status `0` before committing.

---

## G. Review and Commit

```bash
cd ~/Projects/MediBridge
git status --short
git diff --check
git diff docs/TEST_PLAN.md
```

Stage only the reviewed Phase 2I files:

```bash
git add tests/fixtures/core-algorithms/ docs/phase-2i/ docs/TEST_PLAN.md
git diff --cached --check
git diff --cached --stat
git commit -m "feat(phase-2): implement phase 2i regression fixtures and test plan"
```

---

## H. Push to GitHub

```bash
cd ~/Projects/MediBridge
git push -u origin gemini/phase-2i-tests
```

---

## I. Verify Publication

```bash
cd ~/Projects/MediBridge
git rev-parse HEAD
git branch --show-current
git rev-parse --abbrev-ref --symbolic-full-name @{u}
git status --short
git show --stat --oneline HEAD
```

Expected: clean working tree, branch `gemini/phase-2i-tests` tracking `origin/gemini/phase-2i-tests`, and only `tests/fixtures/core-algorithms/*`, `docs/phase-2i/*`, and `docs/TEST_PLAN.md` in the commit.
