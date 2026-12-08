export function pageHref(pageKey, repo, issue) {
  const params = new URLSearchParams();
  if (repo) params.set('repo', repo);
  if (issue && ['workspace', 'review'].includes(pageKey)) {
    params.set('issue', String(issue));
  }
  const qs = params.toString();
  return `./${pageKey}.html${qs ? '?' + qs : ''}`;
}

