// search.field 设为 all 才能覆盖页面，但 hexo-generator-searchdb 会把 source/ 下的
// 静态资源（vendor JS/CSS/JSON）也编进索引，search.xml 会从几十 KB 涨到 1.4 MB，
// 而搜索面板是打开时才拉这个文件的。这里把索引裁回文档条目。
const isDocument = (url) =>
  (/\/$/.test(url) || /\.html$/.test(url)) &&
  !/^\/games\/.+\//.test(url) &&
  !/^\/music\/tracks\//.test(url) &&
  !/^\/bluemap-assets\//.test(url);

const keepDocuments = (xml) =>
  xml.replace(/<entry>[\s\S]*?<\/entry>/g, (entry) => {
    const url = (/<url>([\s\S]*?)<\/url>/.exec(entry) || [])[1] || '';
    return isDocument(url) ? entry : '';
  });

const readRoute = (routeName) => {
  const stream = hexo.route && hexo.route.get(routeName);
  if (!stream || typeof stream.on !== 'function') return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    let content = '';
    stream.on('data', (chunk) => { content += chunk; });
    stream.on('error', reject);
    stream.on('end', () => resolve(content));
  });
};

const SITEMAP_EXCLUDE_RE = /\/(vercel\.json|data\/|404\.html|music\/tracks\/|bluemap-assets\/)/;

const filterSitemap = (xml) =>
  xml.replace(/<url>[\s\S]*?<\/url>\s*/g, (entry) => {
    const loc = (/<loc>([\s\S]*?)<\/loc>/.exec(entry) || [])[1] || '';
    return SITEMAP_EXCLUDE_RE.test(loc) ? '' : entry;
  });

hexo.extend.filter.register('after_generate', async () => {
  if (!hexo.route) return;

  const searchName = hexo.config.search && hexo.config.search.path;
  if (searchName) {
    const xml = await readRoute(searchName);
    if (xml) hexo.route.set(searchName, keepDocuments(xml));
  }

  const sitemapName = hexo.config.sitemap && hexo.config.sitemap.path && hexo.config.sitemap.path[0];
  if (sitemapName) {
    const smXml = await readRoute(sitemapName);
    if (smXml) hexo.route.set(sitemapName, filterSitemap(smXml));
  }
});
