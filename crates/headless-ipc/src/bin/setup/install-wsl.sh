set -eu
windows_cli=$(wslpath -u "$1")
if [[ ! -x $windows_cli ]]; then
    printf 'Windows CLI is unavailable in this distribution: %s\n' "$windows_cli" >&2
    exit 1
fi

bin="$HOME/.local/bin"
launcher="$bin/moongazer-cli"
marker='# Managed by moongazer-cli init'
mkdir -p -- "$bin"
if [[ -L $launcher ]] ||
    { [[ -e $launcher ]] &&
      { [[ ! -f $launcher ]] ||
        { ! grep -Fxq -- "$marker" "$launcher" &&
          ! grep -Fxq -- "windows_cli=$windows_cli" "$launcher"; }; }; }; then
    printf 'Existing launcher was kept: %s\n' "$launcher" >&2
    exit 1
fi

temp=$(mktemp -- "$bin/.moongazer-cli.XXXXXX")
trap 'rm -f -- "$temp"' EXIT
{
    printf '#!/usr/bin/env bash\n%s\nwindows_cli=%q\n' "$marker" "$windows_cli"
    cat <<'LAUNCHER'
set -e
case ${1-} in
    import) path_option=--file ;;
    snapshot) path_option=--output ;;
    *) path_option= ;;
esac
if [[ -n $path_option ]]; then
    args=("$@")
    for ((i = 1; i + 1 < ${#args[@]}; i++)); do
        [[ ${args[i]} == "$path_option" ]] || continue
        case ${args[i+1]} in
            ''|--*|[a-zA-Z]:*|\\\\*) ;;
            *) args[i+1]=$(wslpath -w "$(realpath -m -- "${args[i+1]}")") ;;
        esac
        break
    done
    set -- "${args[@]}"
fi
exec "$windows_cli" "$@"
LAUNCHER
} >"$temp"
chmod 755 -- "$temp"
if [[ -e $launcher ]]; then
    mv -T -- "$temp" "$launcher"
else
    ln -T -- "$temp" "$launcher"
fi
printf 'Installed WSL launcher: %s\n' "$launcher"
case ":$PATH:" in
    *":$bin:"*) ;;
    *) printf 'Add %s to PATH in your WSL shell profile if needed.\n' "$bin" ;;
esac
