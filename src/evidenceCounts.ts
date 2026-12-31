export type Evidence = {linkType:string,linkStatus:string,contentReviewedAt:string|null}
export function evidenceCounts(rows:readonly Evidence[]) {
  return {
    records:rows.length,
    direct:rows.filter(s=>s.linkType==='direct').length,
    reviewed:rows.filter(s=>s.contentReviewedAt).length,
    pending:rows.filter(s=>s.linkStatus!=='opened').length,
  }
}

