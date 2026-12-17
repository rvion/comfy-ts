// comfy-ts's page on rvion.fr: its text, pictures and pages, kept here in site-page/ as the site shows them. sk site
// push puts them live, sk site dev shows them in the site's preview, reloaded on each save (the wiki's
// tools/shipkit/site.md). Its review stamps stay in the site's repo
import { contribute } from 'rvlib-shipkit/src/shipkit-files.ts'

export default contribute({
    site: 'rvion',
    slug: 'comfy-ts',
    out: 'site-page/',
})
