#!/bin/sh
# run the browser login in a loop and count how many actually reach the grades page
ok=0; total=0
while [ "$total" -lt 40 ]; do
	total=$((total + 1))
	node scripts/puppeteer-login.mjs | grep -q StudentSection && ok=$((ok + 1))
	sleep 900
done
echo "$ok/$total reached the grades page"
