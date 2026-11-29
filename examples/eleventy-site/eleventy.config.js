import braceml from '@braceml/eleventy';

export default function (eleventyConfig) {
  // .braceml pages and layouts; components come from src/_includes
  eleventyConfig.addPlugin(braceml, {
    globals: {
      site: 'BraceML on Eleventy',
      formatDate: (date) => date.toLocaleDateString('en', { dateStyle: 'medium', timeZone: 'UTC' }),
    },
  });
  eleventyConfig.addPassthroughCopy('src/style.css');
}

export const config = { dir: { input: 'src' } };
