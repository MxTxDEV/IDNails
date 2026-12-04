#!/usr/bin/env bash
# Cria (ou ajusta) um arquivo de swap no SERVIDOR (VPS) onde o Coolify roda.
#
# Por que aqui e não no Dockerfile: swap é um recurso do kernel do host. O
# `RUN` de um Dockerfile roda sem privilégio e não pode criar nem ativar
# swap; containers usam o swap do servidor (limitado por `--memory-swap`).
# Com 2 GB de swap, o `next build` deixa de ser morto por falta de RAM
# ("exit code 255" no Coolify).
#
# Uso, como root, direto no servidor (não dentro do container):
#   sudo bash scripts/setup-swap.sh        # 2 GB (padrão)
#   sudo bash scripts/setup-swap.sh 4      # 4 GB
# Seguro para rodar de novo: se já existe swap do tamanho pedido, não faz nada.
set -euo pipefail

SIZE_GB="${1:-2}"
SWAPFILE="/swapfile"

if [ "$(id -u)" -ne 0 ]; then
  echo "Rode como root: sudo bash $0 ${SIZE_GB}" >&2
  exit 1
fi
if ! [[ "$SIZE_GB" =~ ^[0-9]+$ ]] || [ "$SIZE_GB" -lt 1 ]; then
  echo "Tamanho inválido: use um número inteiro de GB (ex.: 2)." >&2
  exit 1
fi

WANT_BYTES=$((SIZE_GB * 1024 * 1024 * 1024))

if swapon --show=NAME --noheadings | grep -qx "$SWAPFILE" \
  && [ "$(stat -c %s "$SWAPFILE")" -eq "$WANT_BYTES" ]; then
  echo "Swap de ${SIZE_GB} GB já ativo em ${SWAPFILE}. Nada a fazer."
  swapon --show
  exit 0
fi

# Garante espaço em disco antes de mexer (precisa do tamanho + 1 GB de folga).
AVAIL_KB=$(df --output=avail / | tail -1 | tr -d ' ')
if [ "$AVAIL_KB" -lt $(((SIZE_GB + 1) * 1024 * 1024)) ]; then
  echo "Pouco espaço livre em / para criar ${SIZE_GB} GB de swap." >&2
  exit 1
fi

if swapon --show=NAME --noheadings | grep -qx "$SWAPFILE"; then
  swapoff "$SWAPFILE"
fi
rm -f "$SWAPFILE"

# fallocate é rápido; em alguns sistemas de arquivos (ex.: btrfs, XFS antigo)
# gera arquivo com buracos que o swapon recusa — aí cai para dd.
if ! fallocate -l "${SIZE_GB}G" "$SWAPFILE" 2>/dev/null; then
  dd if=/dev/zero of="$SWAPFILE" bs=1M count=$((SIZE_GB * 1024)) status=progress
fi
chmod 600 "$SWAPFILE"
mkswap "$SWAPFILE" >/dev/null
if ! swapon "$SWAPFILE" 2>/dev/null; then
  rm -f "$SWAPFILE"
  dd if=/dev/zero of="$SWAPFILE" bs=1M count=$((SIZE_GB * 1024)) status=progress
  chmod 600 "$SWAPFILE"
  mkswap "$SWAPFILE" >/dev/null
  swapon "$SWAPFILE"
fi

# Persiste após reboot (sem duplicar a linha).
if ! grep -qE "^${SWAPFILE}[[:space:]]" /etc/fstab; then
  echo "${SWAPFILE} none swap sw 0 0" >> /etc/fstab
fi

# Usa o swap só quando a RAM aperta (padrão do Ubuntu/Debian é 60).
sysctl -w vm.swappiness=10 >/dev/null
if ! grep -q "^vm.swappiness" /etc/sysctl.conf 2>/dev/null; then
  echo "vm.swappiness=10" >> /etc/sysctl.conf
fi

echo "Swap de ${SIZE_GB} GB criado e ativo em ${SWAPFILE}."
swapon --show
free -h
