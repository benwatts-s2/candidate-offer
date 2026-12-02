/** Prefilled message templates for recruiters (spec 4.2 step 3, 4). */
export function candidateEmail(opts: { link: string; recruiterName: string; company?: string | null; role?: string | null }) {
  const at = opts.company ? ` from ${opts.company}` : '';
  return {
    subject: `Understanding your offer${at}`,
    body: `Hi,

I know start-up offers can be hard to read, especially the equity. I've set up a private page where you can see what your offer${at} is actually worth in different scenarios, what it would cost to keep your options if you left early, and how it compares with other offers.

${opts.link}

It's private to you: I only see your numbers if you choose to share them. It also gives you a list of good questions to ask, which I'm happy to help with.

${opts.recruiterName}`,
  };
}

export function candidateLinkedIn(opts: { link: string; company?: string | null }) {
  return `Here's a private page to help you understand your ${opts.company ? `${opts.company} ` : ''}offer and the equity. Only you can see your numbers unless you choose to share: ${opts.link}`;
}

export function companyRequestMessage(opts: { link: string; recruiterName: string; role?: string | null }) {
  return `Hi,

To help our candidate${opts.role ? ` for the ${opts.role} role` : ''} understand their equity, could you fill in a few cap-table figures here? It takes about two minutes, the link is confidential and you won't see the candidate's analysis.

${opts.link}

Thanks,
${opts.recruiterName}`;
}
