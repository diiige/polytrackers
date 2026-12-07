// Inject the profile-picture display helper into HTML pages, leaving API routes
// and static assets untouched. The Pages Function API keeps its own routing.
export async function onRequest(context) {
  const { pathname } = new URL(context.request.url);
  if (pathname.startsWith("/api/") || /\.[^/]+$/.test(pathname)) {
    return context.next();
  }

  const response = await context.next();
  if (!(response.headers.get("content-type") || "").includes("text/html")) {
    return response;
  }

  return new HTMLRewriter()
    .on("body", {
      element(element) {
        element.append('<script src="/profile-picture-display.js" defer></script>', {
          html: true,
        });
      },
    })
    .transform(response);
}
