#!/usr/bin/env bash
# Stawia TESTOWY serwer poczty (Dovecot IMAP + Postfix SMTP, TLS z własnym CA) na Ubuntu 24.04,
# z dwiema skrzynkami: alice@test.local / alice-pass-123 oraz bob@test.local / bob-pass-456.
# Tylko do testów, na maszynie wirtualnej / w kontenerze. NIE uruchamiaj na produkcyjnym serwerze poczty.
set -euo pipefail
apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -y -q dovecot-imapd dovecot-lmtpd postfix
mkdir -p /etc/testca && cd /etc/testca
openssl req -x509 -newkey rsa:2048 -nodes -keyout ca.key -out ca.crt -days 30 -subj "/CN=jmail Test CA"
openssl req -newkey rsa:2048 -nodes -keyout mail.key -out mail.csr -subj "/CN=mail.test.local"
printf "subjectAltName=DNS:mail.test.local\n" > ext.cnf
openssl x509 -req -in mail.csr -CA ca.crt -CAkey ca.key -CAcreateserial -out mail.crt -days 30 -extfile ext.cnf
chmod 600 *.key
grep -q mail.test.local /etc/hosts || echo "127.0.0.1 mail.test.local other.test.local" >> /etc/hosts
id vmail >/dev/null 2>&1 || useradd -r -u 5000 -d /var/vmail -s /usr/sbin/nologin vmail
mkdir -p /var/vmail && chown vmail:vmail /var/vmail
cat > /etc/dovecot/users <<EOF
alice@test.local:$(doveadm pw -s SHA512-CRYPT -p 'alice-pass-123'):5000:5000::/var/vmail/test.local/alice
bob@test.local:$(doveadm pw -s SHA512-CRYPT -p 'bob-pass-456'):5000:5000::/var/vmail/test.local/bob
EOF
chown root:dovecot /etc/dovecot/users && chmod 640 /etc/dovecot/users
cat > /etc/dovecot/dovecot.conf <<'EOF'
protocols = imap lmtp
listen = 127.0.0.1
ssl = required
ssl_cert = </etc/testca/mail.crt
ssl_key = </etc/testca/mail.key
ssl_min_protocol = TLSv1.2
disable_plaintext_auth = yes
auth_mechanisms = plain login
mail_location = maildir:~/Maildir
first_valid_uid = 5000
passdb {
  driver = passwd-file
  args = scheme=SHA512-CRYPT /etc/dovecot/users
}
userdb {
  driver = passwd-file
  args = /etc/dovecot/users
}
service imap-login {
  inet_listener imap {
    port = 143
  }
  inet_listener imaps {
    port = 993
    ssl = yes
  }
}
service lmtp {
  unix_listener /var/spool/postfix/private/dovecot-lmtp {
    mode = 0600
    user = postfix
    group = postfix
  }
}
service auth {
  unix_listener /var/spool/postfix/private/auth {
    mode = 0660
    user = postfix
    group = postfix
  }
}
namespace inbox {
  inbox = yes
  mailbox Drafts {
    special_use = \Drafts
    auto = subscribe
  }
  mailbox Sent {
    special_use = \Sent
    auto = subscribe
  }
  mailbox Trash {
    special_use = \Trash
    auto = subscribe
  }
  mailbox Junk {
    special_use = \Junk
    auto = subscribe
  }
  mailbox Archive {
    special_use = \Archive
    auto = subscribe
  }
}
EOF
postconf -e "myhostname = mail.test.local" "mydestination = localhost" "inet_interfaces = loopback-only" "inet_protocols = ipv4" \
 "virtual_mailbox_domains = test.local" "virtual_transport = lmtp:unix:private/dovecot-lmtp" \
 "smtpd_tls_cert_file = /etc/testca/mail.crt" "smtpd_tls_key_file = /etc/testca/mail.key" "smtpd_tls_security_level = may" \
 "smtpd_sasl_type = dovecot" "smtpd_sasl_path = private/auth" "smtputf8_enable = yes" \
 "smtpd_relay_restrictions = permit_mynetworks permit_sasl_authenticated defer_unauth_destination"
grep -q '^submission ' /etc/postfix/master.cf || cat >> /etc/postfix/master.cf <<'EOF'
submission inet n       -       y       -       -       smtpd
  -o smtpd_tls_security_level=encrypt
  -o smtpd_sasl_auth_enable=yes
  -o smtpd_tls_auth_only=yes
  -o smtpd_client_restrictions=permit_sasl_authenticated,reject
  -o smtpd_relay_restrictions=permit_sasl_authenticated,reject
  -o smtpd_sender_login_maps=inline:{alice@test.local=alice@test.local,bob@test.local=bob@test.local}
  -o smtpd_sender_restrictions=reject_sender_login_mismatch
submissions inet n       -       y       -       -       smtpd
  -o smtpd_tls_wrappermode=yes
  -o smtpd_sasl_auth_enable=yes
  -o smtpd_client_restrictions=permit_sasl_authenticated,reject
  -o smtpd_relay_restrictions=permit_sasl_authenticated,reject
  -o smtpd_sender_login_maps=inline:{alice@test.local=alice@test.local,bob@test.local=bob@test.local}
  -o smtpd_sender_restrictions=reject_sender_login_mismatch
EOF
(dovecot reload 2>/dev/null || dovecot) && (postfix reload 2>/dev/null || postfix start)
echo "Gotowe. Testy uruchom z:  NODE_EXTRA_CA_CERTS=/etc/testca/ca.crt npm test"
