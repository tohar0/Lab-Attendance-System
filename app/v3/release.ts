import {version} from './version';

// Both the rendered layout and version endpoint use the same deployment ID.
export const release={version,build:process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || version};
