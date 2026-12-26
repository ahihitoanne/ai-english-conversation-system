import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Search } from "lucide-react";
import { getApiBaseUrl, requestJson } from "@/lib/api/client";

type Entry = {
  id: number; lemma: string; pos: string; definition: string; source: string;
  ipa?: string; example?: string; scenario_id?: number;
};
const parts: Record<string, string> = {n:"Danh từ", v:"Động từ", a:"Tính từ", s:"Tính từ", r:"Trạng từ"};

export function Dictionary({ open }: {open: (id: number) => void}) {
  const [input, setInput] = useState("compensation");
  const [query, setQuery] = useState({ term: input, offset: 0 });
  const [entries, setEntries] = useState<Entry[]>([]);
  const [status, setStatus] = useState("Đang tra cứu…");
  useEffect(() => {
    const controller = new AbortController();
    setStatus("Đang tra cứu…");
    const params = new URLSearchParams({q: query.term, offset: String(query.offset)});
    requestJson<Entry[]>(getApiBaseUrl() + "/dictionary?" + params, {signal: controller.signal})
      .then(rows => {
        if (controller.signal.aborted) return;
        setEntries(rows);
        setStatus(rows.length ? "" : query.offset ? "Đã hết kết quả." : "Không tìm thấy từ phù hợp.");
      }).catch(() => {
        if (!controller.signal.aborted) setStatus("Không tải được từ điển. Hãy thử lại.");
      });
    return () => controller.abort();
  }, [query]);

  return <section className="vt-dictionary">
    <form onSubmit={event => {
      event.preventDefault();
      if (input.trim()) setQuery({term: input.trim(), offset: 0});
    }}>
      <input type="search" aria-label="Từ tiếng Anh" placeholder="Nhập từ hoặc cụm từ tiếng Anh" value={input}
        maxLength={100} onChange={event => setInput(event.target.value)} />
      <button className="vt-btn dark-btn" disabled={!input.trim()}><Search size={17}/>Tra từ</button>
    </form>
    <p>Ưu tiên nghĩa trong bài học, sau đó đến định nghĩa tiếng Anh và các từ bắt đầu bằng “{query.term}”.</p>
    <small>Định nghĩa tiếng Anh được chọn từ <a href="https://github.com/globalwordnet/english-wordnet/releases/tag/2026-edition">Open English WordNet 2026</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></small>
    {status ? <p role="status">{status}</p> :
      <div className="vt-definitions">{entries.map(item => <article key={item.id}>
        <small>{item.scenario_id ? "Trong bài học" : parts[item.pos] ?? item.pos}</small>
        <h3>{item.lemma} <small>{item.ipa}</small></h3>
        <p>{item.definition}</p>
        {item.example && <blockquote lang="en">{item.example}</blockquote>}
        {item.scenario_id && <button className="vt-btn" onClick={() => open(item.scenario_id!)}>
          Mở tình huống <ArrowRight size={16}/></button>}
      </article>)}</div>}
    <div className="vt-actions">
      {query.offset > 0 && <button className="vt-btn" onClick={() => setQuery({...query, offset: query.offset - 20})}><ArrowLeft size={16}/>Trang trước</button>}
      {!status && entries.length === 20 && query.offset < 100000 && <button className="vt-btn" onClick={() => setQuery({...query, offset: query.offset + 20})}>Trang sau<ArrowRight size={16}/></button>}
    </div>
  </section>;
}
