# Drip-Sense website

A Serverpod server, without a database, that serves the public website.
The landing page comes from `dashboard/site`. The ward at `/app/` is `apps/dashboard` with a simulated hub in the browser.
The prototype is unvalidated and is not a medical device.

    make -C ../.. site     # writes web/app (run `npm ci --prefix ../../dashboard` once first)
    dart run bin/main.dart # http://localhost:8082

First deploy to Serverpod Cloud (run in this folder):

    serverpod cloud launch

Later deploys: build the site again, then `serverpod cloud deploy`.
Check the upload includes web/app: `serverpod cloud deploy --wet-run --show-files`.
