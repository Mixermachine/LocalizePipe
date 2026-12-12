@echo off
title Plan D - 9b-opt generation, 123 tags x 2 arms (live progress)
echo ============================================================
echo  Plan D: index-translate:9b-opt, A0 empty + S1 shipped, 246 cells
echo  Progress follows. Window closes when the run ends.
echo ============================================================
node eval/scripts/measure_steering_arms.js --round=planD --arms-file=eval/steering/arms_planD.json --families=index-translate-9b --generate-timeout-ms=120000 --targets=af,am,an,ar,ar-EG,ar-MA,as,az,ba,be,bg,bh,bjn-Latn,bn,bo,ca,ckb,cnr-Cyrl,cnr-Latn,co,crh-Latn,cs,cv,cy,de,dv,dz,eo,et,eu,fi,fo,fr,fy,ga,gd,gl,gu,ha,he,hi,ht,hu,hy,ia,ig,io,iw,ji,jv,ka,km,kr,ku-Latn,ky,la,lb,li,lo,lv,mg,mi,ml,mn,mo,mr,ms-Arab,mt,my,nd,nl,nn,nr,ny,oc,om,os,pa-Arab,pl,ps,rm,rn,rw,sa,sd-Arab,sd-Deva,se,si,sk,sl,sm,sn,so,sq,sr-Cyrl,sr-ME,st,su,sw,sw-KE,sw-TZ,ta,tg,th,ti,tk,tk-Latn,tl,tt,tt-Latn,ug,ur,uz,uz-Cyrl,uz-Latn,xh,xsr-Tibt,yi,yo,zh,zh-CN,zh-TW,zu
set RC=%ERRORLEVEL%
echo === generation returned %RC% ===
if not "%RC%"=="0" exit /b %RC%
node eval/scripts/stage_steering_arm_runs.js --round=planD --arms=A0,S1
set RC=%ERRORLEVEL%
echo === staging returned %RC% ===
if not "%RC%"=="0" exit /b %RC%
node eval/scripts/check_round_complete.js --round=planD --arms=A0,S1 --family=index-translate-9b --expect=123
set RC=%ERRORLEVEL%
echo === gate: %RC% ===
exit /b %RC%
