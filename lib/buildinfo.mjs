// What a build depends on that the running server must agree with.
import { config } from '../site.config.mjs';
import * as content from './content.mjs';
import { PUBLISH } from './content.mjs';

export const buildInfo = () => ({ siteUrl: config.siteUrl, siteName: config.siteName, operator: config.operator, supportEmail: config.supportEmail, priceCents: config.priceCents, currency: config.currency, states: PUBLISH().size ? content.stateSlugs() : 'all' });
