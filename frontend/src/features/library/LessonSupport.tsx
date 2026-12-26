import { useEffect, useState } from "react";
import { getApiBaseUrl, requestJson } from "@/lib/api/client";
import type { Scenario } from "@/types/chat";
import { exampleFor } from "@/lib/scenarioGuide";

type Pair = {reply:string;hint:string};
type Support = {challenge:string;dialogue:Pair[];phrases:Pair[]};
const empty: Support = {challenge:"",dialogue:[],phrases:[]};

export function useSupport(id:number, admin=false) {
  const url = getApiBaseUrl()+"/scenarios/"+id+"/support";
  const [data,setData] = useState<Support>(empty);
  const [state,setState] = useState("loading");
  useEffect(() => {
    const controller = new AbortController();
    setState("loading");
    setData(empty);
    requestJson<Support>(url+(admin?"/admin":""),{signal:controller.signal})
      .then(value => {if(!controller.signal.aborted){setData(value);setState("ready");}})
      .catch(() => {if(!controller.signal.aborted)setState("error");});
    return () => controller.abort();
  },[url,admin]);
  return {data,setData,state,setState,url};
}

export function SupportEditor({scenario:s}: {scenario:Scenario}) {
  const {data,setData,state,setState,url} = useSupport(s.id,true);
  const [notice,setNotice] = useState("");
  function change(patch:Partial<Support>){
    setData({...data,...patch});
    setNotice("");
  }
  if (state==="loading") return <p>Đang tải mẫu…</p>;
  if (state==="error") return <p role="alert">Không tải được mẫu. Hãy mở lại bài.</p>;
  return <details className="vt-support">
    <summary>Thử thách, hội thoại dự phòng và mẫu câu</summary>
    <form onSubmit={async e=>{
      e.preventDefault();
      setState("saving");
      try {
        const value = await requestJson<Support>(url,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
        setData(value);setNotice("Đã lưu nội dung cho bài này.");
      } catch {setNotice("Chưa lưu được. Hãy kiểm tra các ô trống và kết nối.");}
      finally {setState("ready");}
    }}>
      <fieldset disabled={state==="saving"}>
        <label>Tình huống phát sinh<input maxLength={500} value={data.challenge} onChange={e=>change({challenge:e.target.value})}/></label>
        {(["dialogue","phrases"] as const).map(key=>{
          const dialog=key==="dialogue";
          const rows=data[key];
          return <section key={key}>
            <h3>{dialog ? "Lượt dự phòng" : "Mẫu câu trong bài"}</h3>
            {dialog && <p>Sau mỗi câu của học viên, ứng dụng dùng lần lượt các lời đáp và gợi ý này khi chạy chế độ câu mẫu. Hết danh sách sẽ quay lại từ đầu.</p>}
            {rows.map((line,i)=><div key={i}>
              {(["reply","hint"] as const).map((field,j)=><label key={field}>
                {(dialog?["AI trả lời","Gợi ý cho học viên"]:["Mẫu tiếng Anh","Nghĩa tiếng Việt"])[j]} {i+1}
                <input value={line[field]} required maxLength={500} onChange={e=>change({[key]:rows.map((r,n)=>n===i?{...r,[field]:e.target.value}:r)})}/>
              </label>)}
              <button type="button" className="vt-btn" onClick={()=>change({[key]:rows.filter((_,n)=>n!==i)})}>Bỏ dòng</button>
            </div>)}
            <button className="vt-btn" type="button" disabled={rows.length>=30} onClick={()=>change({[key]:[...rows,{reply:"",hint:""}]})}>+ Thêm dòng</button>
            {dialog && !rows.length && <button type="button" className="vt-btn" onClick={()=>change({dialogue:[
              {reply:"Could you tell me a little more?",hint:exampleFor(s.goals[1])?.[1] || s.vocabulary_items[1]?.example_sentence || "Let me explain."},
              {reply:"Is there anything else you would like to add?",hint:exampleFor(s.goals[2])?.[1] || s.vocabulary_items[2]?.example_sentence || "That's all, thank you."}
            ]})}>Nạp từ mẫu</button>}
          </section>;
        })}
        <button className="vt-btn dark-btn">{state==="saving"?"Đang lưu…":"Lưu thử thách và mẫu"}</button>
        <p role="status">{notice}</p>
      </fieldset>
    </form>
  </details>;
}
