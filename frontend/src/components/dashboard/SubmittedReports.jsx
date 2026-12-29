import { useEffect, useState } from 'react';
import { apiGet } from '../../api/client';

export default function SubmittedReports() {
    const [cursors, setCursors] = useState([]);
    const [page, setPage] = useState(null);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);

    const after = cursors.at(-1);

    useEffect(() => {
        let active = true;
        const suffix = after ? `?after=${encodeURIComponent(after)}` : '';

        apiGet('/dashboard/reports' + suffix)
            .then((data) => {
                if (active) setPage(data);
            })
            .catch(() => {
                if (active) setFailed(true);
            });

        return () => {
            active = false;
        };
    }, [after, attempt]);

    function navigate(next) {
        setPage(null);
        setFailed(false);
        setCursors(next);
        setAttempt((value) => value + 1);
    }

    const button =
        'rounded-lg border px-3 py-2 text-sm font-medium disabled:opacity-50';

    return (
        <section aria-labelledby="submitted-title" className="space-y-4">
            <h2 id="submitted-title" className="text-lg font-bold">
                Reports I Submitted
            </h2>

            {failed ? (
                <div role="alert" className="space-y-2">
                    <p>Could not load your reports.</p>
                    <button
                        type="button"
                        className={button}
                        onClick={() => navigate(cursors)}
                    >
                        Retry
                    </button>
                </div>
            ) : !page ? (
                <p role="status">Loading your reports…</p>
            ) : (
                <>
                    {page.reports.length === 0 ? (
                        <p role="status">
                            {after
                                ? 'No more reports.'
                                : 'You haven’t submitted any reports yet.'}
                        </p>
                    ) : (
                        <ul className="space-y-3">
                            {page.reports.map(
                                ({ receiptId, submittedAt, targetType, status }) => (
                                    <li
                                        key={receiptId}
                                        className="rounded-xl border p-4"
                                        style={{ borderColor: 'var(--border)' }}
                                    >
                                        <div className="flex flex-wrap justify-between gap-2 font-semibold">
                                            <span>{targetType}</span>
                                            <span>{status}</span>
                                        </div>

                                        <div
                                            className="mt-2 text-sm"
                                            style={{ color: 'var(--muted)' }}
                                        >
                                            Submitted{' '}
                                            <time dateTime={submittedAt}>
                                                {new Date(submittedAt).toLocaleString()}
                                            </time>

                                            <p className="break-all">
                                                Receipt ID: {receiptId}
                                            </p>
                                        </div>
                                    </li>
                                )
                            )}
                        </ul>
                    )}

                    {(after || page.hasMore) && (
                        <nav
                            aria-label="Report pages"
                            className="flex items-center justify-between gap-2"
                        >
                            <button
                                type="button"
                                className={button}
                                disabled={!after}
                                onClick={() => navigate(cursors.slice(0, -1))}
                            >
                                Previous
                            </button>

                            <span aria-live="polite">
                                Page {cursors.length + 1}
                            </span>

                            <button
                                type="button"
                                className={button}
                                disabled={!page.hasMore}
                                onClick={() =>
                                    navigate([
                                        ...cursors,
                                        page.reports.at(-1).receiptId,
                                    ])
                                }
                            >
                                Next
                            </button>
                        </nav>
                    )}
                </>
            )}
        </section>
    );
}