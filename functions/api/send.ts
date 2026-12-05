import { sendResend, type ResendEnvironment } from '../../server/resend.ts';
export const onRequest = ({ request, env }: { request: Request; env?: ResendEnvironment }) => sendResend(request, fetch, env);
