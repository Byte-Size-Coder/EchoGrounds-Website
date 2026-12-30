# EchoGrounds Help Centre

The website is built from the static files in this repository and the EchoGrounds Knowledge Base. Only the generated `_site` directory should be served. Node 22.22 or newer is sufficient. The build uses no npm packages.

## One-time activation

1. In [Notion connections](https://www.notion.so/my-integrations), create an internal connection with read content access. In the Knowledge Base database's Connections menu grant it access to that database only. The data source ID is in tools/notion.mjs. The authoring database contains internal pages, so keep the credential private.
2. Set [the website repository Actions secret](https://github.com/Byte-Size-Coder/EchoGrounds-Website/settings/secrets/actions) named NOTION_TOKEN to the connection secret. Do not put it in a frontend environment variable, file, chat or workflow input.
3. Make sure the website changes are on main. Under [Pages settings](https://github.com/Byte-Size-Coder/EchoGrounds-Website/settings/pages) choose GitHub Actions as the source. Confirm the custom domain remains www.echogrounds.ca and HTTPS is enabled.
4. Run [Publish EchoGrounds website](https://github.com/Byte-Size-Coder/EchoGrounds-Website/actions/workflows/help.yml) on main. Check both jobs, then visit /help/, /help/signing-in/ and /help/guides.json. Confirm the index is readable from a community origin in a browser before deploying the app. If the manifest cannot load, the app still links to the Help Centre.
5. Deploy the app through its separate release process after the website works. Check Help & Support → Documentation Guide with learner and admin accounts and the sign-in help link when signed out.

The workflow runs daily at 10:13 UTC (5:13 a.m. EST or 6:13 a.m. EDT), on pushes to main and on manual dispatch. Scheduled runs can be delayed. Review failed runs. The previous site stays live if a build fails, including any article you intended to withdraw. For urgent removal verify the replacement deployment immediately. Never store restricted data in a public article.

## Editorial checklist

- Set Audience to Public or Admin and Documentation Status to Published. Both audiences are publicly readable. Internal, archived, draft and review pages are excluded. To withdraw, change status and check the next successful deployment. Last Updated controls the displayed date.
- Use headings, paragraphs, lists, quotes, toggles and code. Links to other published Notion articles become website links. References to unpublished Notion articles become plain text. Keep private names and details out of link labels and body text.
- Replace yellow screenshot instructions with directly uploaded PNG, JPEG or WebP images up to 12 MB. Remove personal details, private URLs and tokens, and provide descriptive captions. Uncaptioned screenshots are omitted with warnings. For withheld screenshots, delete the old block and insert a clean new upload. Use fictional names and emails. Alt text takes precedence over captions, followed by reviewed block descriptions.
- Do not put screenshots in a synced block or child page. Unsupported block formats or failed downloads can stop deployment. Review warnings in Actions.
- Existing URLs are mapped in tools/slugs.json. New articles default to a stable guide-ID URL. To choose a readable URL, add a unique lowercase hyphenated slug before first publication. Do not change published slugs without redirects.
- Edit [Help Centre Quick Answers](https://app.notion.com/p/4469bf1fff958104804ce3595f127168) in Notion. Use Heading 2 for each question followed by paragraphs or lists. Keep the page Published and Public and connected to the website. Removing access removes the answers on the next successful sync. Check the GitHub Actions summary for excluded page counts and image totals. The guide catalogue, article text, navigation, search and images are generated on each deployment. Update the static asset list in tools/build.mjs if adding new top-level site sections.

## Local checks

Run from the website root.

```sh
node --test tools/help.test.mjs
node tools/build.mjs --empty
```

For a live build use `node tools/build.mjs` with NOTION_TOKEN supplied by a secure environment. Each build replaces _site. Serve _site as the document root to check absolute links. Do not commit build output.
