#!/bin/sh
# Démarre la pile : la correction des droits du volume s'exécute d'abord (son container est supprimé ensuite).
set -e
cd "$(dirname "$0")"
docker compose run --rm --no-deps iris-init-perms
docker compose up -d "$@"
