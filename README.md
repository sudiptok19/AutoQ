# AutoQ demo frontend build

This branch holds the production frontend assets from source commit 8ef38464fb020316b145b8b099e48925d0b4401b. It includes the enlarged Packing QR. The compiled frontend uses the live API mode.

Serve the dist directory as the frontend, with SPA fallback to index.html. Route /api, /ws and /openapi.json to the backend on the same trusted origin. The acceptance backend was 08288283e7f15e2fa769abf75c194df19fa9fcce at database revision 0011_event_task_links.

The build manifest lists SHA-256 digests for every production asset. Opus supplies the separate Mac recording dataset and environment.
