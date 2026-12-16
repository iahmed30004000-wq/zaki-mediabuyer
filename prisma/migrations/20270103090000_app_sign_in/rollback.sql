-- Rollback of 20270103090000_app_sign_in: drops the two tables (programs signed in through the browser are signed out; nothing else depends on them).
DROP TABLE "AppSignInCode";
DROP TABLE "AppDevice";
