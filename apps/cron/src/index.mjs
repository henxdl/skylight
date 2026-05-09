


async function run(env) {
	if (!env.CRON_SECRET || !env.TARGET_URL) return { skipped: 'not configured' };
	return { skipped: 'nothing to do yet' };
}

export default {
	async scheduled(_event, env, ctx) {
		ctx.waitUntil(run(env).then((s) => console.log('cron', JSON.stringify(s))));
	},

};
