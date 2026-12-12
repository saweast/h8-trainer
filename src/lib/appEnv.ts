/**
 * True in the staging build (`vite build --mode staging`, staging.h8-trainer.com). Vite replaces
 * MODE at build time, so code behind this flag is dropped from the production bundle.
 */
export const isStaging = import.meta.env.MODE === 'staging'
