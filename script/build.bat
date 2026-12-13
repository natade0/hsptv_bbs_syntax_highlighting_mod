@echo off
setlocal
pushd "%~dp0.." || exit /b 1

if not exist "node_modules\.bin\rollup.cmd" (
    call npm.cmd ci --include=dev
    if errorlevel 1 goto finish
)
call npm.cmd run build

:finish
set "buildExitCode=%errorlevel%"
popd
exit /b %buildExitCode%
