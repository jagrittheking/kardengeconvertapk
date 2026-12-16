#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
"$ROOT_DIR/scripts/install-repos.sh"

mkdir -p "$ROOT_DIR/.cache"
TRUSTSTORE="$ROOT_DIR/.cache/cacerts.jks"
if [ ! -f "$TRUSTSTORE" ] && [ -f /etc/ssl/certs/ca-certificates.crt ] && command -v keytool >/dev/null 2>&1; then
  echo "Building local Java truststore at $TRUSTSTORE ..."
  python3 -c "
import os, subprocess, tempfile
pem = open('/etc/ssl/certs/ca-certificates.crt').read()
certs = [c + '-----END CERTIFICATE-----\n' for c in pem.split('-----END CERTIFICATE-----\n') if '-----BEGIN CERTIFICATE-----' in c]
with tempfile.TemporaryDirectory() as d:
    for i, c in enumerate(certs):
        p = os.path.join(d, f'c{i}.pem')
        open(p, 'w').write(c)
        subprocess.run(['keytool', '-importcert', '-noprompt', '-alias', f'ca{i}', '-file', p, '-keystore', '$TRUSTSTORE', '-storepass', 'changeit', '-storetype', 'JKS'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
"
fi

if [ -f "$TRUSTSTORE" ]; then
  export JAVA_OPTS="${JAVA_OPTS:-} -Djavax.net.ssl.trustStore=$TRUSTSTORE -Djavax.net.ssl.trustStorePassword=changeit"
  export GRADLE_OPTS="${GRADLE_OPTS:-} -Djavax.net.ssl.trustStore=$TRUSTSTORE -Djavax.net.ssl.trustStorePassword=changeit"
fi

echo "Building JADX CLI from repos/jadx ..."
(cd "$ROOT_DIR/repos/jadx" && ./gradlew :jadx-cli:installDist -x test --no-daemon)

echo "Building Apktool JAR from repos/apktool ..."
(cd "$ROOT_DIR/repos/apktool" && ./gradlew shadowJar -x test --no-daemon)

echo "Done! Native JADX & Apktool are ready. Start the local engine with: npm run server"
