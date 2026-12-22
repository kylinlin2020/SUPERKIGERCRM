# shellcheck shell=sh
# The NocoCRM installer: checks Docker, writes compose.yml, .env and config/config.yml under one directory, backs up
# the data before another image starts on it, starts NocoCRM with PostgreSQL and waits until it answers.
# bundle.mjs puts the messages (i18n/) and compose.yml in front of this file and calls main on the last line.

NOCOCRM_HOME="${NOCOCRM_HOME:-$HOME/.nococrm}"
ENV_FILE="$NOCOCRM_HOME/.env"
COMPOSE_FILE="$NOCOCRM_HOME/compose.yml"
DATA_DIR="$NOCOCRM_HOME/data"
CONFIG_DIR="$NOCOCRM_HOME/config"
CONFIG_FILE="$CONFIG_DIR/config.yml"
BACKUP_DIR="$NOCOCRM_HOME/backups"
# Tests run a second installation beside a real one under another project name.
COMPOSE_PROJECT="${NOCOCRM_PROJECT:-nococrm}"
BACKUPS_KEPT=3
# The first start runs every migration and, with --sample-data, builds the sample records.
START_TIMEOUT=600

DEFAULT_IMAGE_REPOSITORY="nocobase/nococrm"
DEFAULT_POSTGRES_IMAGE="postgres:16"

LANG_CODE="en-US"
LANG_EXPLICIT=0
DRY_RUN=0
ACTION="install"
PURGE=0
BIND_OPTION=""
PORT_OPTION=""
ORIGIN_OPTION=""
MIRROR=""
VERSION_OPTION=""
SAMPLE_DATA_OPTION=""

if [ -t 1 ] && [ -z "${NO_COLOR-}" ]; then
  C_BOLD=$(printf '\033[1m')
  C_RED=$(printf '\033[31m')
  C_GREEN=$(printf '\033[32m')
  C_YELLOW=$(printf '\033[33m')
  C_RESET=$(printf '\033[0m')
else
  C_BOLD="" C_RED="" C_GREEN="" C_YELLOW="" C_RESET=""
fi

# --- messages ---------------------------------------------------------------

# i18n_load LOCALE defines every MSG_* variable: English first, then the chosen language over it, so a key a
# translation lacks falls back to English. Returns 1 for a language that is not bundled.
i18n_load() {
  i18n_en_US
  [ "$1" = "en-US" ] && return 0
  for _il_locale in $I18N_LOCALES; do
    if [ "$_il_locale" = "$1" ]; then
      "i18n_$(printf '%s' "$1" | tr '-' '_')"
      return 0
    fi
  done
  return 1
}

# t KEY [ARG...] prints the message KEY, a printf format, without a trailing newline.
t() {
  _t_key=$1
  shift
  eval "_t_fmt=\${MSG_${_t_key}-}"
  [ -n "$_t_fmt" ] || _t_fmt=$_t_key
  # shellcheck disable=SC2059
  printf -- "$_t_fmt" "$@"
}

step() { printf '\n%s==>%s %s%s%s\n' "$C_GREEN" "$C_RESET" "$C_BOLD" "$(t "$@")" "$C_RESET"; }
info() { printf '    %s\n' "$(t "$@")"; }
ok() { printf '  %s✓%s %s\n' "$C_GREEN" "$C_RESET" "$(t "$@")"; }
warn() { printf '  %s!%s %s\n' "$C_YELLOW" "$C_RESET" "$(t "$@")" >&2; }
plan() { printf '  - %s\n' "$(t "$@")"; }
die() {
  printf '\n%s%s%s\n' "$C_RED" "$(t "$@")" "$C_RESET" >&2
  exit 1
}

is_dry_run() { [ "$DRY_RUN" = 1 ]; }
have() { command -v "$1" >/dev/null 2>&1; }

# rand_hex BYTES prints BYTES random bytes as hexadecimal.
rand_hex() { od -An -N"$1" -tx1 /dev/urandom | tr -d ' \n'; }

# env_get NAME prints NAME's value in .env, empty when it is not there.
env_get() {
  [ -f "$ENV_FILE" ] || return 0
  sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1
}

# env_set NAME VALUE writes NAME=VALUE into .env, replacing an earlier line.
env_set() {
  if grep -q "^$1=" "$ENV_FILE" 2>/dev/null; then
    _es_tmp="$ENV_FILE.tmp"
    (umask 077 && awk -v name="$1" -v value="$2" 'index($0, name "=") == 1 { print name "=" value; next } { print }' "$ENV_FILE" >"$_es_tmp")
    mv "$_es_tmp" "$ENV_FILE"
  else
    printf '%s=%s\n' "$1" "$2" >>"$ENV_FILE"
  fi
}

# compose ARGS... is `docker compose` bound to this installation. Compose prefers the caller's environment over
# .env, so the variables it reads are cleared for it.
compose() {
  (
    unset NOCOCRM_IMAGE POSTGRES_IMAGE BIND PORT PUBLIC_ORIGIN LOCALE SAMPLE_DATA POSTGRES_PASSWORD \
      ADMIN_USERNAME ADMIN_EMAIL ADMIN_PASSWORD NOCOCRM_UID NOCOCRM_GID
    docker compose -p "$COMPOSE_PROJECT" -f "$COMPOSE_FILE" --env-file "$ENV_FILE" "$@"
  )
}

# --- options ----------------------------------------------------------------

usage() {
  printf '%s\n' "$(t usage "$I18N_LOCALES")"
}

parse_args() {
  while [ $# -gt 0 ]; do
    case "$1" in
      --lang | --port | --host | --origin | --mirror | --version)
        [ $# -ge 2 ] || die option_needs_value "$1"
        set_option "$1" "$2"
        shift
        ;;
      --lang=* | --port=* | --host=* | --origin=* | --mirror=* | --version=*)
        set_option "${1%%=*}" "${1#*=}"
        ;;
      --sample-data) SAMPLE_DATA_OPTION=true ;;
      --dry-run) DRY_RUN=1 ;;
      --uninstall) ACTION="uninstall" ;;
      --purge) PURGE=1 ;;
      -h | --help) ACTION="help" ;;
      *) die option_unknown "$1" ;;
    esac
    shift
  done
  [ "$PURGE" = 0 ] || [ "$ACTION" = uninstall ] || die purge_needs_uninstall
}

set_option() {
  case "$1" in
    --lang)
      LANG_CODE=$2
      LANG_EXPLICIT=1
      ;;
    --port)
      case "$2" in
        '' | *[!0-9]*) die port_invalid "$2" ;;
      esac
      [ "$2" -ge 1 ] && [ "$2" -le 65535 ] || die port_invalid "$2"
      PORT_OPTION=$2
      ;;
    --host) BIND_OPTION=$2 ;;
    --origin)
      case "$2" in
        http://* | https://*) ORIGIN_OPTION=${2%/} ;;
        *) die origin_invalid "$2" ;;
      esac
      ;;
    --mirror)
      _so_mirror=${2#http://}
      _so_mirror=${_so_mirror#https://}
      MIRROR=${_so_mirror%/}
      ;;
    --version) VERSION_OPTION=${2#v} ;;
  esac
}

# The language decides how every later message reads, including the errors about other options, so it is found
# before the options are parsed for real.
find_lang() {
  while [ $# -gt 0 ]; do
    case "$1" in
      --lang) [ $# -ge 2 ] && LANG_CODE=$2 ;;
      --lang=*) LANG_CODE=${1#--lang=} ;;
    esac
    shift
  done
}

# --- checks -----------------------------------------------------------------

preflight() {
  step step_preflight
  case "$(uname -s)" in
    Linux | Darwin) ;;
    MINGW* | MSYS* | CYGWIN*) die preflight_windows_shell ;;
    *) die preflight_os_unsupported "$(uname -s)" ;;
  esac
  case "$(uname -m)" in
    x86_64 | amd64 | arm64 | aarch64) ;;
    *) die preflight_arch_unsupported "$(uname -m)" ;;
  esac
  have curl || die preflight_missing curl
  have docker || die preflight_no_docker
  docker info >/dev/null 2>&1 || die preflight_docker_down
  _pf_compose=$(docker compose version --short 2>/dev/null || true)
  [ -n "$_pf_compose" ] || die preflight_no_compose
  ok preflight_docker "$(docker version --format '{{.Server.Version}}' 2>/dev/null || printf '?')" "$_pf_compose"
}

# --- settings ---------------------------------------------------------------

probe_host() {
  case "$S_BIND" in
    0.0.0.0) printf '%s' 127.0.0.1 ;;
    :: | '[::]') printf '%s' '[::1]' ;;
    '['*']') printf '%s' "$S_BIND" ;;
    *:*) printf '%s' "[$S_BIND]" ;;
    *) printf '%s' "$S_BIND" ;;
  esac
}

# port_holder PORT prints what already listens on PORT at the address NocoCRM is published on: the Docker container
# that holds it, or "-" for another program; nothing when the port is free. NocoCRM's own container holding it does not
# count, since starting again replaces it. curl exits with 7 only when nothing accepts the connection.
port_holder() {
  if docker ps --filter "label=com.docker.compose.project=$COMPOSE_PROJECT" --format '{{.Ports}}' 2>/dev/null |
    grep -q ":$1->"; then
    return 0
  fi
  _ph_status=0
  curl -s -o /dev/null --noproxy '*' --connect-timeout 2 --max-time 3 "http://$(probe_host):$1/" 2>/dev/null ||
    _ph_status=$?
  [ "$_ph_status" -eq 7 ] && return 0
  _ph_name=$(docker ps --format '{{.Names}} {{.Ports}}' 2>/dev/null | grep ":$1->" | head -n 1 | cut -d ' ' -f 1)
  printf '%s\n' "${_ph_name:--}"
}

# free_port_after PORT prints the first free port among the hundred after PORT, or nothing.
free_port_after() {
  _fp_port=$1
  _fp_last=$(($1 + 100))
  while [ "$_fp_port" -lt "$_fp_last" ] && [ "$_fp_port" -lt 65535 ]; do
    _fp_port=$((_fp_port + 1))
    if [ -z "$(port_holder "$_fp_port")" ]; then
      printf '%s\n' "$_fp_port"
      return 0
    fi
  done
}

# check_port runs before anything is written. On a first installation without --port, a busy default port is
# replaced by the next free one, and the address follows it unless --origin was given. A port someone chose, with
# --port or in an existing installation, is never changed behind their back: the installer stops and suggests one.
check_port() {
  _cp_holder=$(port_holder "$S_PORT")
  if [ -z "$_cp_holder" ]; then
    ok port_free "$S_PORT"
    return 0
  fi
  _cp_next=$(free_port_after "$S_PORT")
  if [ -z "$PORT_OPTION" ] && [ -z "$(env_get PORT)" ] && [ -n "$_cp_next" ]; then
    [ -z "$ORIGIN_OPTION" ] && [ "$S_ORIGIN" = "http://127.0.0.1:$S_PORT" ] && S_ORIGIN="http://127.0.0.1:$_cp_next"
    ok port_switched "$S_PORT" "$_cp_next"
    S_PORT=$_cp_next
    return 0
  fi
  _cp_next=${_cp_next:-13100}
  if [ "$_cp_holder" != "-" ]; then
    die port_in_use_container "$S_PORT" "$_cp_holder" "$_cp_next"
  fi
  die port_in_use "$S_PORT" "$_cp_next"
}

# settings decides every value .env holds: what .env already has, unless an option changes it.
settings() {
  _s_repository=$DEFAULT_IMAGE_REPOSITORY
  _s_postgres=$DEFAULT_POSTGRES_IMAGE
  if [ -n "$MIRROR" ]; then
    _s_repository="$MIRROR/nocobase/nococrm"
    _s_postgres="$MIRROR/nocobase/postgres:16"
  fi
  if [ -n "${NOCOCRM_IMAGE-}" ]; then
    S_IMAGE=$NOCOCRM_IMAGE
  elif [ -n "$VERSION_OPTION" ] || [ -n "$MIRROR" ] || [ -z "$(env_get NOCOCRM_IMAGE)" ]; then
    S_IMAGE="$_s_repository:${VERSION_OPTION:-latest}"
  else
    S_IMAGE=$(env_get NOCOCRM_IMAGE)
  fi
  if [ -n "${POSTGRES_IMAGE-}" ]; then
    S_POSTGRES=$POSTGRES_IMAGE
  elif [ -n "$MIRROR" ] || [ -z "$(env_get POSTGRES_IMAGE)" ]; then
    S_POSTGRES=$_s_postgres
  else
    S_POSTGRES=$(env_get POSTGRES_IMAGE)
  fi
  S_BIND=${BIND_OPTION:-$(env_get BIND)}
  S_BIND=${S_BIND:-127.0.0.1}
  S_PORT=${PORT_OPTION:-$(env_get PORT)}
  S_PORT=${S_PORT:-13000}
  S_ORIGIN=${ORIGIN_OPTION:-$(env_get PUBLIC_ORIGIN)}
  # Without --origin the address follows the port, also when the port changes.
  if [ -z "$ORIGIN_OPTION" ] && { [ -z "$S_ORIGIN" ] || [ "$S_ORIGIN" = "http://127.0.0.1:$(env_get PORT)" ]; }; then
    S_ORIGIN="http://127.0.0.1:$S_PORT"
  fi
  if [ "$LANG_EXPLICIT" = 1 ] || [ -z "$(env_get LOCALE)" ]; then
    S_LOCALE=$LANG_CODE
  else
    S_LOCALE=$(env_get LOCALE)
  fi
  S_SAMPLE_DATA=${SAMPLE_DATA_OPTION:-$(env_get SAMPLE_DATA)}
  S_SAMPLE_DATA=${S_SAMPLE_DATA:-false}
  S_ADMIN_USERNAME=$(env_get ADMIN_USERNAME)
  S_ADMIN_USERNAME=${S_ADMIN_USERNAME:-admin}
  S_ADMIN_EMAIL=$(env_get ADMIN_EMAIL)
  S_ADMIN_EMAIL=${S_ADMIN_EMAIL:-admin@example.com}
  S_ADMIN_PASSWORD=$(env_get ADMIN_PASSWORD)
  S_POSTGRES_PASSWORD=$(env_get POSTGRES_PASSWORD)
}

write_files() {
  step step_config
  if is_dry_run; then
    plan dry_write "$COMPOSE_FILE"
    [ -f "$ENV_FILE" ] || plan dry_write "$ENV_FILE"
    print_settings
    return 0
  fi
  mkdir -p "$NOCOCRM_HOME"
  chmod 700 "$NOCOCRM_HOME"
  # Docker would create a missing bind directory as root on Linux, where NocoCRM then cannot write to it.
  mkdir -p "$DATA_DIR/storage" "$DATA_DIR/postgres" "$CONFIG_DIR"

  template_compose_yml | sed "s/^name: .*/name: $COMPOSE_PROJECT/" >"$COMPOSE_FILE.tmp"
  mv "$COMPOSE_FILE.tmp" "$COMPOSE_FILE"

  # .env holds the passwords, so it is private from its first byte.
  if [ ! -f "$ENV_FILE" ]; then
    (umask 077 && printf '%s\n' "$(t env_header)" >"$ENV_FILE")
  fi
  chmod 600 "$ENV_FILE"
  if [ -z "$S_ADMIN_PASSWORD" ]; then
    S_ADMIN_PASSWORD=$(rand_hex 8)
    [ "${#S_ADMIN_PASSWORD}" -eq 16 ] || die secret_failed
  fi
  if [ -z "$S_POSTGRES_PASSWORD" ]; then
    S_POSTGRES_PASSWORD=$(rand_hex 24)
    [ "${#S_POSTGRES_PASSWORD}" -eq 48 ] || die secret_failed
  fi
  env_set NOCOCRM_IMAGE "$S_IMAGE"
  env_set POSTGRES_IMAGE "$S_POSTGRES"
  env_set BIND "$S_BIND"
  env_set PORT "$S_PORT"
  env_set PUBLIC_ORIGIN "$S_ORIGIN"
  env_set LOCALE "$S_LOCALE"
  env_set SAMPLE_DATA "$S_SAMPLE_DATA"
  [ -n "$(env_get NOCOCRM_UID)" ] || env_set NOCOCRM_UID "$(id -u)"
  [ -n "$(env_get NOCOCRM_GID)" ] || env_set NOCOCRM_GID "$(id -g)"
  env_set ADMIN_USERNAME "$S_ADMIN_USERNAME"
  env_set ADMIN_EMAIL "$S_ADMIN_EMAIL"
  env_set ADMIN_PASSWORD "$S_ADMIN_PASSWORD"
  env_set POSTGRES_PASSWORD "$S_POSTGRES_PASSWORD"
  ok config_written "$NOCOCRM_HOME"
  print_settings
}

print_settings() {
  info settings_image "$S_IMAGE"
  info settings_postgres "$S_POSTGRES"
  info settings_address "$S_ORIGIN" "$S_BIND" "$S_PORT"
}

# write_app_config writes config/config.yml once with the image's own `config init`, which generates the secret
# key from the example. A config.yml that is already there belongs to the user and is kept, on an upgrade too. The
# database connection comes from compose.yml's DB_* variables, which win over the file. The command runs as the
# image's own user and prints the file, since the CLI needs a user the image knows.
write_app_config() {
  if [ -f "$CONFIG_FILE" ]; then
    info app_config_kept "$CONFIG_FILE"
    return 0
  fi
  if ! (umask 077 && docker run --rm --network none --entrypoint sh "$S_IMAGE" -c \
    'node dist/cli/index.js config init --dialect postgres --config /tmp/config.yml >/dev/null && cat /tmp/config.yml' \
    >"$CONFIG_FILE.tmp" 2>/dev/null) || [ ! -s "$CONFIG_FILE.tmp" ]; then
    rm -f "$CONFIG_FILE.tmp"
    die app_config_failed "$S_IMAGE"
  fi
  mv "$CONFIG_FILE.tmp" "$CONFIG_FILE"
  ok app_config_written "$CONFIG_FILE"
}

# --- start ------------------------------------------------------------------

# pull IMAGE pulls one image. An image that cannot be pulled but is already here still starts, so a re-run works
# offline and a locally built image can be tried; without a local copy there is nothing to run. Docker's own progress
# is shown, since the first pull takes minutes and a silent one looks stuck.
pull() {
  info pulling "$1"
  if docker pull "$1"; then
    ok pulled "$1"
  elif docker image inspect "$1" >/dev/null 2>&1; then
    warn pull_failed_local "$1"
  else
    die pull_failed "$1"
  fi
}

has_data() {
  [ -n "$(ls -A "$DATA_DIR/postgres" 2>/dev/null || true)" ]
}

# backup archives data/ before another image starts on it: with the containers stopped, PostgreSQL's files are
# complete and still. Its files belong to another user on Linux, so a root container reads them, then hands the
# archive to the invoking user.
backup() {
  _b_name="$(date -u +%Y%m%d-%H%M%S).tar.gz"
  info backing_up "$BACKUP_DIR/$_b_name"
  mkdir -p "$BACKUP_DIR"
  compose stop >/dev/null 2>&1 || true
  if ! docker run --rm -u 0 --entrypoint sh \
    -e "BACKUP_NAME=$_b_name" -e "BACKUP_OWNER=$(id -u):$(id -g)" \
    -v "$DATA_DIR:/backup-src:ro" -v "$BACKUP_DIR:/backup-dst" "$S_POSTGRES" \
    -c 'tar -czf "/backup-dst/$BACKUP_NAME" -C /backup-src . && chown "$BACKUP_OWNER" "/backup-dst/$BACKUP_NAME"'; then
    rm -f "$BACKUP_DIR/$_b_name" 2>/dev/null || true
    die backup_failed "$DATA_DIR"
  fi
  # The names sort by time, so the glob lists the oldest first.
  _b_count=0
  for _b_file in "$BACKUP_DIR"/*.tar.gz; do
    if [ -f "$_b_file" ]; then _b_count=$((_b_count + 1)); fi
  done
  for _b_file in "$BACKUP_DIR"/*.tar.gz; do
    [ "$_b_count" -gt "$BACKUPS_KEPT" ] || break
    rm -f "$_b_file"
    _b_count=$((_b_count - 1))
  done
  ok backed_up "$BACKUP_DIR/$_b_name"
}

# running_image prints the image ID the application container runs, empty when it does not exist.
running_image() {
  _ri_id=$(compose ps -a -q nococrm 2>/dev/null | head -n 1)
  [ -n "$_ri_id" ] || return 0
  docker inspect --format '{{.Image}}' "$_ri_id" 2>/dev/null || true
}

# wait_http URL waits until the URL answers 200, quietly. False when it does not within the timeout.
wait_http() {
  _wh_deadline=$(($(date +%s) + START_TIMEOUT))
  # --noproxy: a proxy from the environment cannot reach this machine's 127.0.0.1.
  until curl -fsS --noproxy '*' --max-time 5 -o /dev/null "$1" 2>/dev/null; do
    [ "$(date +%s)" -lt "$_wh_deadline" ] || return 1
    sleep 3
  done
}

start() {
  step step_start
  _st_url="http://$(probe_host):$S_PORT/api/healthz"
  if is_dry_run; then
    plan dry_pull "$S_IMAGE"
    plan dry_pull "$S_POSTGRES"
    [ -f "$CONFIG_FILE" ] || plan dry_write "$CONFIG_FILE"
    plan dry_backup "$BACKUP_DIR"
    plan dry_start "$_st_url"
    return 0
  fi
  pull "$S_IMAGE"
  pull "$S_POSTGRES"
  write_app_config
  # A new image migrates the database on its first start, so the data is backed up before it does.
  _st_before=$(running_image)
  _st_after=$(docker image inspect --format '{{.Id}}' "$S_IMAGE" 2>/dev/null || true)
  if has_data && [ "$_st_before" != "$_st_after" ]; then
    backup
  fi
  compose up -d --remove-orphans >/dev/null 2>&1 || die start_failed "$COMPOSE_FILE"
  info waiting "$START_TIMEOUT"
  wait_http "$_st_url" || die start_timeout "$START_TIMEOUT" "$COMPOSE_FILE"
  ok started "$S_ORIGIN"
}

summary() {
  printf '\n%s%s%s\n' "$C_BOLD" "$(t summary_ready)" "$C_RESET"
  info summary_url "$S_ORIGIN/"
  info summary_account "$S_ADMIN_USERNAME" "$S_ADMIN_EMAIL"
  info summary_password "$S_ADMIN_PASSWORD"
  info summary_password_note "$ENV_FILE"
  info summary_files "$NOCOCRM_HOME"
  info summary_logs "docker compose -f $COMPOSE_FILE logs -f nococrm"
  info summary_stop "docker compose -f $COMPOSE_FILE down"
}

# --- uninstall --------------------------------------------------------------

uninstall() {
  step step_uninstall
  if is_dry_run; then
    plan dry_stop "$COMPOSE_PROJECT"
    [ "$PURGE" = 0 ] || plan dry_remove "$NOCOCRM_HOME"
    return 0
  fi
  if [ -f "$COMPOSE_FILE" ] && have docker && docker info >/dev/null 2>&1; then
    if compose down --remove-orphans >/dev/null 2>&1; then
      ok stopped "$COMPOSE_PROJECT"
    else
      warn stop_failed "$COMPOSE_PROJECT"
    fi
  fi
  if [ "$PURGE" = 1 ]; then
    if [ -d "$DATA_DIR/postgres" ] && have docker; then
      # PostgreSQL's files belong to another user on Linux, so a root container removes them.
      docker run --rm -u 0 --entrypoint sh -v "$DATA_DIR:/data" "$(env_get POSTGRES_IMAGE)" \
        -c 'rm -rf /data/postgres' >/dev/null 2>&1 || true
    fi
    rm -rf "$NOCOCRM_HOME"
    ok removed "$NOCOCRM_HOME"
  else
    info kept "$NOCOCRM_HOME"
  fi
}

main() {
  find_lang "$@"
  i18n_load "$LANG_CODE" || {
    _m_lang=$LANG_CODE
    LANG_CODE=en-US
    i18n_load en-US
    die lang_unsupported "$_m_lang" "$I18N_LOCALES"
  }
  parse_args "$@"
  case "$ACTION" in
    help)
      usage
      return 0
      ;;
    uninstall)
      uninstall
      return 0
      ;;
  esac
  is_dry_run && printf '%s\n' "$(t dry_run_notice)"
  preflight
  settings
  check_port
  write_files
  start
  is_dry_run || summary
}
