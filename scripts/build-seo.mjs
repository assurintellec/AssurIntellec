import fs from 'node:fs';
import {files,pageInfo,renderHtml,sitemap,robots} from '../seo-engine.mjs';
const s=JSON.parse(fs.readFileSync('content/site.json')),d=JSON.parse(fs.readFileSync('content/services.json'));
for(const file of files){if(file==='why-us-detail.html')continue;const info=pageInfo(s,d,file);if(info)fs.writeFileSync(file,renderHtml(fs.readFileSync(file,'utf8'),s,d,info));}
fs.writeFileSync('sitemap.xml',sitemap(s,d));fs.writeFileSync('robots.txt',robots(s));
console.log('Static SEO snapshots regenerated. Why Us query variants are rendered by the Worker.');
