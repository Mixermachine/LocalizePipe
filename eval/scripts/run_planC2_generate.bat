@echo off
title Plan C2 generation - live progress - 84 directives x 2 arms
echo ============================================================
echo  Plan C2 resume: 84 tags x 2 arms, translategemma:12b-opt
echo  Per-string timeout 90s so one bad tag cannot stall the round.
echo ============================================================
node eval/scripts/measure_steering_arms.js --round=planC2 --arms-file=eval/steering/arms_planC2.json --families=translategemma-12b --generate-timeout-ms=90000 --targets=af,ar,ar-EG,ar-MA,as,az,ba,be,bg,bn,ca,ckb,cnr-Cyrl,cnr-Latn,co,crh-Latn,cs,cv,cy,eo,et,eu,fi,fo,fy,ga,gd,gl,gu,ha,he,hi,ht,hu,hy,ia,iw,ji,jv,ka,kr,ku-Latn,la,lb,lo,lv,mi,ml,mr,ms-Arab,mt,nl,nn,om,pa-Arab,pl,ps,sd-Deva,si,sk,sl,sn,so,sq,sr-Cyrl,sr-ME,sw,sw-KE,sw-TZ,ta,tg,th,tk-Latn,tl,ug,ur,uz,uz-Latn,yi,yo,zh,zh-CN,zh-TW,zu
echo.
echo === generation returned %ERRORLEVEL% - staging ===
node eval/scripts/stage_steering_arm_runs.js --round=planC2 --arms=A0,S1
echo === staging returned %ERRORLEVEL% - finished ===
