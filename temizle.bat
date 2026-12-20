@echo off
echo GITHUB geçmişini temizler
git checkout --orphan temp_branch
git add .
git commit -m "ilk surum"
git branch -D main
git branch -m main
git push -f origin main
git log --oneline