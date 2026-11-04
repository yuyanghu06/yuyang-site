# Project notes

## November 4, 2026 — Public Fetch client identity

Host Fetch's public OAuthclientdescription at https://www.yuyang-hu.org/oauth-client.json during testing. User selects existingpersonal domain instead a newsubdomain/dedicateddomain for now. Register temporaryHTTP127.0.0.1 callback using nativeportexception; do not host callbacks or credentials on this site. Source change is isolated from dirtydev and based currentproduction/mainaf22b2c. Futureidentitydomain changes belong to Fetch configuration and may require new sign-in.

Publication complete: canonicalidentityURL returns200/JSON; main sourcecommit6c99ed7 productionREADY. Existingwwwhomepage still200. No realprovideraccountlogin claimed.
