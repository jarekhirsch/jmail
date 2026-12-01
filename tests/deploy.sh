#!/bin/bash
# "wgranie przez FTP": skopiowanie plików do /var/www/html/<dir>, czysty stan
DIR=${1:-poczta}
DEST=/var/www/html/$DIR
rm -rf $DEST && mkdir -p $DEST
SRC=${SRC:-$(cd "$(dirname "$0")/.." && pwd)}
cp -r "$SRC/." $DEST/
rm -rf $DEST/tests $DEST/node_modules
rm -f $DEST/app/key.php
if [ -z "$NO_MAILCFG" ]; then
EXTRA_CFG="    'mail_server' => 'mail.test.local',
    'allowed_domains' => ['test.local'],
$EXTRA_CFG"
fi
if [ -n "$EXTRA_CFG" ]; then python3 - "$DEST/config.php" "$EXTRA_CFG" <<'PY'
import sys,re; p,extra=sys.argv[1],sys.argv[2]; s=open(p).read()
for k in set(re.findall(r"'(\w+)'\s*=>", extra)): s=re.sub(r"\n[ \t]*'"+k+r"'\s*=>[^\n]*", "", s)
s=s.replace("return [","return [\n"+extra,1); open(p,'w').write(s)
PY
fi
chown -R www-data:www-data $DEST
