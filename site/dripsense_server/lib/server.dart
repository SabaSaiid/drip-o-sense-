import 'dart:io';


import 'src/generated/serverpod.dart';

/// Serves the built website in web/app. Build it with `npm run build:site` in dashboard/.
void run(List<String> args) async {
  final pod = Serverpod(args);

  // The demo's own entry, so /app/ does not fall back to the landing page.
  pod.webServer.addRoute(StaticRoute.file(File('web/app/app/index.html')), '/app');
  pod.webServer.addRoute(
    SpaRoute(Directory('web/app'), fallback: File('web/app/index.html')),
  );

  await pod.start();
}
