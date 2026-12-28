import fs from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

// Keep relative imports (including the lazy avatar) inside a single release.
// A workflow rerun can change deployed config even when the commit is unchanged.
export function versionPages(site, build) {
  if (!/^\d+-\d+$/.test(build)) throw Error('Invalid Pages build ID');
  const dir = 'build-' + build;
  const release = join(site, dir);
  fs.mkdirSync(join(release, 'vendor'), {recursive: true});
  fs.renameSync(join(site, 'js'), join(release, 'js'));
  for (const file of ['ride.js', 'ride.css']) {
    fs.renameSync(join(site, 'vendor', file), join(release, 'vendor', file));
  }

  const page = join(site, 'index.html');
  const index = fs.readFileSync(page, 'utf8')
    .replace('<html lang="en">', '<html lang="en" data-build="' + build + '">')
    .replace('href="style.css"', 'href="style.css?v=' + build + '"')
    .replace("import('./js/app.js')", "import('./" + dir + "/js/app.js')");
  if (!index.includes(dir + '/js/app.js')) throw Error('Missing RideTrace entry point');
  fs.writeFileSync(page, index);

  // Before build-specific URLs, cached HTML loaded this unversioned script.
  // Send that page to fresh HTML instead of booting code against the wrong DOM.
  fs.mkdirSync(join(site, 'js'));
  fs.writeFileSync(join(site, 'js/app.js'), `
    const url = new URL(location.href);
    if (url.searchParams.get('v') !== '${build}') {
      url.searchParams.set('v', '${build}');
      location.replace(url.href);
    }
  `);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  versionPages('_site', process.env.GITHUB_RUN_ID + '-' + process.env.GITHUB_RUN_ATTEMPT);
}
