# Deploy on GitHub Pages

Push the project to a GitHub repository. In **Settings → Pages**, select **GitHub Actions** as the build source. The included workflow builds and deploys `dist` when the default branch changes. The workflow is configured for `main`. It can also be run manually from the Actions tab.

Vite uses relative asset URLs for project sites hosted below the repository path. The service worker uses the same relative scope. Local library data belongs to the browser and site origin, so export your backup before moving from a local URL to Pages.

For a local production check, run `npm run build` and `npm run preview`.
