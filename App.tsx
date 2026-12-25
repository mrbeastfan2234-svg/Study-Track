import React, { useEffect, useMemo, useState } from "react";
import { SafeAreaView, View, Text, TouchableOpacity, TextInput, ScrollView, StyleSheet, Modal, Alert, ActivityIndicator, StatusBar, KeyboardAvoidingView, Platform } from "react-native";
import * as SQLite from "expo-sqlite";
import Svg, { Circle } from "react-native-svg";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import * as DocumentPicker from "expo-document-picker";

const dbPromise = SQLite.openDatabaseAsync("studytrack.db");
const palette = ["#DDF4E5", "#DFF1FF", "#EEE7FF", "#FFF2CE", "#FFE5E8", "#DDF5F2"];
const colors = { bg:"#F5FAF6", white:"#FFFFFF", green:"#319B69", deep:"#205E45", mint:"#E3F5E9", text:"#20352B", sub:"#789084", line:"#E7EFE9", blue:"#E3F1FF", lavender:"#EFE9FF", yellow:"#FFF4D8", red:"#FFE8E8" };

type Exam = {id:number; name:string; date:string};
type Subject = {id:number; exam_id:number; name:string; color:number};
type Chapter = {id:number; subject_id:number; name:string; position:number};
type Topic = {id:number; chapter_id:number; name:string; done:number; position:number};

async function initDB() {
  const db = await dbPromise;
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS exams (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, date TEXT DEFAULT '');
    CREATE TABLE IF NOT EXISTS subjects (id INTEGER PRIMARY KEY AUTOINCREMENT, exam_id INTEGER NOT NULL, name TEXT NOT NULL, color INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS chapters (id INTEGER PRIMARY KEY AUTOINCREMENT, subject_id INTEGER NOT NULL, name TEXT NOT NULL, position INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS topics (id INTEGER PRIMARY KEY AUTOINCREMENT, chapter_id INTEGER NOT NULL, name TEXT NOT NULL, done INTEGER DEFAULT 0, position INTEGER DEFAULT 0);
  `);
  return db;
}
async function all<T>(sql:string, params:any[]=[]):Promise<T[]> { const db=await dbPromise; return await db.getAllAsync<T>(sql, params); }
async function run(sql:string, params:any[]=[]):Promise<void> { const db=await dbPromise; await db.runAsync(sql, params); }

function ProgressRing({value,size=100}:{value:number;size?:number}) {
  const stroke=9, r=(size-stroke)/2, circumference=2*Math.PI*r, offset=circumference*(1-value/100);
  return <View style={{width:size,height:size,alignItems:"center",justifyContent:"center"}}>
    <Svg width={size} height={size} style={{position:"absolute"}}>
      <Circle cx={size/2} cy={size/2} r={r} stroke="#E8F1EA" strokeWidth={stroke} fill="none"/>
      <Circle cx={size/2} cy={size/2} r={r} stroke={colors.green} strokeWidth={stroke} strokeLinecap="round" fill="none" strokeDasharray={`${circumference} ${circumference}`} strokeDashoffset={offset} rotation="-90" origin={`${size/2}, ${size/2}`}/>
    </Svg>
    <Text style={{fontSize:size>90?23:16,fontWeight:"900",color:colors.deep}}>{value}%</Text>
  </View>;
}

export default function App() {
  const [ready,setReady]=useState(false);
  const [tab,setTab]=useState("হোম");
  const [exams,setExams]=useState<Exam[]>([]);
  const [subjects,setSubjects]=useState<Subject[]>([]);
  const [chapters,setChapters]=useState<Chapter[]>([]);
  const [topics,setTopics]=useState<Topic[]>([]);
  const [selectedExam,setSelectedExam]=useState<Exam|null>(null);
  const [selectedSubject,setSelectedSubject]=useState<Subject|null>(null);
  const [selectedChapter,setSelectedChapter]=useState<Chapter|null>(null);
  const [modal,setModal]=useState<{visible:boolean;kind:string;id?:number;parentId?:number;value?:string}>({visible:false,kind:""});
  const [field,setField]=useState("");
  const [dateField,setDateField]=useState("");
  const [busy,setBusy]=useState(false);

  const refresh=async()=>{
    const [e,s,c,t]=await Promise.all([
      all<Exam>("SELECT * FROM exams ORDER BY id DESC"),
      all<Subject>("SELECT * FROM subjects ORDER BY id"),
      all<Chapter>("SELECT * FROM chapters ORDER BY position,id"),
      all<Topic>("SELECT * FROM topics ORDER BY position,id")
    ]);
    setExams(e);setSubjects(s);setChapters(c);setTopics(t);
  };
  useEffect(()=>{(async()=>{try{await initDB();await refresh();}catch(e){Alert.alert("সমস্যা","তথ্যভান্ডার চালু করা যায়নি।");}finally{setReady(true);}})();},[]);

  const total=topics.length, done=topics.filter(t=>t.done===1).length, remaining=total-done, percent=total?Math.round(done/total*100):0;
  const examStats=(examId:number)=>{
    const sids=subjects.filter(s=>s.exam_id===examId).map(s=>s.id);
    const cids=chapters.filter(c=>sids.includes(c.subject_id)).map(c=>c.id);
    const ts=topics.filter(t=>cids.includes(t.chapter_id));
    const d=ts.filter(t=>t.done===1).length;
    return {total:ts.length,done:d,percent:ts.length?Math.round(d/ts.length*100):0};
  };
  const subjectStats=(subjectId:number)=>{
    const cids=chapters.filter(c=>c.subject_id===subjectId).map(c=>c.id);
    const ts=topics.filter(t=>cids.includes(t.chapter_id));
    const d=ts.filter(t=>t.done===1).length;
    return {total:ts.length,done:d,percent:ts.length?Math.round(d/ts.length*100):0};
  };

  const openAdd=(kind:string,parentId?:number,item?:any)=>{
    setField(item?.name||"");setDateField(item?.date||"");
    setModal({visible:true,kind,parentId,id:item?.id});
  };
  const saveModal=async()=>{
    const name=field.trim();
    if(!name){Alert.alert("তথ্য প্রয়োজন","একটি নাম লিখুন।");return;}
    const {kind,id,parentId}=modal;
    if(kind==="exam"){
      if(id) await run("UPDATE exams SET name=?,date=? WHERE id=?",[name,dateField,id]);
      else await run("INSERT INTO exams(name,date) VALUES(?,?)",[name,dateField]);
    } else if(kind==="subject"){
      if(id) await run("UPDATE subjects SET name=? WHERE id=?",[name,id]);
      else await run("INSERT INTO subjects(exam_id,name,color) VALUES(?,?,?)",[parentId,name,subjects.length%palette.length]);
    } else if(kind==="chapter"){
      if(id) await run("UPDATE chapters SET name=? WHERE id=?",[name,id]);
      else await run("INSERT INTO chapters(subject_id,name,position) VALUES(?,?,?)",[parentId,name,chapters.length]);
    } else if(kind==="topic"){
      if(id) await run("UPDATE topics SET name=? WHERE id=?",[name,id]);
      else await run("INSERT INTO topics(chapter_id,name,position) VALUES(?,?,?)",[parentId,name,topics.length]);
    }
    setModal({visible:false,kind:""});await refresh();
  };
  const remove=async(kind:string,id:number)=>{
    Alert.alert("মুছে ফেলবেন?","এই তথ্যের অধীনস্থ তথ্যও মুছে যেতে পারে।",[
      {text:"বাতিল",style:"cancel"},
      {text:"মুছে ফেলুন",style:"destructive",onPress:async()=>{
        if(kind==="exam"){
          const ss=subjects.filter(s=>s.exam_id===id);for(const s of ss){const cc=chapters.filter(c=>c.subject_id===s.id);for(const c of cc){await run("DELETE FROM topics WHERE chapter_id=?",[c.id]);}await run("DELETE FROM chapters WHERE subject_id=?",[s.id]);}
          await run("DELETE FROM subjects WHERE exam_id=?",[id]);await run("DELETE FROM exams WHERE id=?",[id]);
          if(selectedExam?.id===id)setSelectedExam(null);
        } else if(kind==="subject"){
          for(const c of chapters.filter(c=>c.subject_id===id))await run("DELETE FROM topics WHERE chapter_id=?",[c.id]);
          await run("DELETE FROM chapters WHERE subject_id=?",[id]);await run("DELETE FROM subjects WHERE id=?",[id]);setSelectedSubject(null);
        } else if(kind==="chapter"){
          await run("DELETE FROM topics WHERE chapter_id=?",[id]);await run("DELETE FROM chapters WHERE id=?",[id]);setSelectedChapter(null);
        } else await run("DELETE FROM topics WHERE id=?",[id]);
        await refresh();
      }}
    ]);
  };
  const toggleTopic=async(t:Topic)=>{await run("UPDATE topics SET done=? WHERE id=?",[t.done?0:1,t.id]);await refresh();};

  const exportBackup=async()=>{
    try{
      const backup={version:1,exams,subjects,chapters,topics};
      const uri=FileSystem.documentDirectory+"studytrack-backup.json";
      await FileSystem.writeAsStringAsync(uri,JSON.stringify(backup,null,2));
      if(await Sharing.isAvailableAsync())await Sharing.shareAsync(uri,{mimeType:"application/json",dialogTitle:"StudyTrack ব্যাকআপ"});
      else Alert.alert("ব্যাকআপ তৈরি হয়েছে",uri);
    }catch{Alert.alert("ব্যাকআপ ব্যর্থ","আবার চেষ্টা করুন।");}
  };
  const importBackup=async()=>{
    try{
      const result=await DocumentPicker.getDocumentAsync({type:"application/json",copyToCacheDirectory:true});
      if(result.canceled)return;
      const raw=await FileSystem.readAsStringAsync(result.assets[0].uri);
      const b=JSON.parse(raw);
      if(!b.exams||!b.subjects||!b.chapters||!b.topics)throw new Error("Invalid");
      Alert.alert("ব্যাকআপ পুনরুদ্ধার","বর্তমান তথ্যের সঙ্গে ব্যাকআপের তথ্য যুক্ত করা হবে।",[
        {text:"বাতিল",style:"cancel"},
        {text:"পুনরুদ্ধার",onPress:async()=>{
          for(const e of b.exams)await run("INSERT INTO exams(name,date) VALUES(?,?)",[e.name,e.date||""]);
          const newExams=await all<Exam>("SELECT * FROM exams ORDER BY id DESC");
          // Restore by original exam order, mapping inserted IDs.
          const inserted=newExams.slice(0,b.exams.length).reverse();
          const examMap:any={};b.exams.forEach((e:any,i:number)=>examMap[e.id]=inserted[i]?.id);
          const subjectMap:any={};
          for(const s of b.subjects){await run("INSERT INTO subjects(exam_id,name,color) VALUES(?,?,?)",[examMap[s.exam_id],s.name,s.color||0]);const x=await all<any>("SELECT last_insert_rowid() as id");subjectMap[s.id]=x[0].id;}
          const chapterMap:any={};
          for(const c of b.chapters){await run("INSERT INTO chapters(subject_id,name,position) VALUES(?,?,?)",[subjectMap[c.subject_id],c.name,c.position||0]);const x=await all<any>("SELECT last_insert_rowid() as id");chapterMap[c.id]=x[0].id;}
          for(const t of b.topics)await run("INSERT INTO topics(chapter_id,name,done,position) VALUES(?,?,?,?)",[chapterMap[t.chapter_id],t.name,t.done?1:0,t.position||0]);
          await refresh();Alert.alert("সফল","ব্যাকআপের তথ্য যুক্ত হয়েছে।");
        }}
      ]);
    }catch{Alert.alert("পুনরুদ্ধার ব্যর্থ","সঠিক StudyTrack ব্যাকআপ ফাইল নির্বাচন করুন।");}
  };

  const Header=({title,subtitle}:{title:string;subtitle?:string})=><View style={styles.header}><View><Text style={styles.appName}>StudyTrack</Text><Text style={styles.pageTitle}>{title}</Text>{subtitle?<Text style={styles.sub}>{subtitle}</Text>:null}</View><View style={styles.logo}><Text style={{fontSize:22}}>📚</Text></View></View>;
  const Card=({children,style}:any)=><View style={[styles.card,style]}>{children}</View>;
  const Button=({title,onPress,light=false}:any)=><TouchableOpacity onPress={onPress} style={[styles.button,light&&styles.buttonLight]}><Text style={[styles.buttonText,light&&{color:colors.deep}]}>{title}</Text></TouchableOpacity>;
  const ProgressBar=({value,color=colors.green}:{value:number;color?:string})=><View style={styles.track}><View style={[styles.fill,{width:`${value}%`,backgroundColor:color}]}/></View>;
  const topBar=(title:string,back:()=>void)=><View style={styles.subHeader}><TouchableOpacity onPress={back}><Text style={styles.back}>‹ ফিরে যান</Text></TouchableOpacity><Text style={styles.subTitle}>{title}</Text></View>;

  const home=()=> <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{paddingBottom:22}}>
    <Header title="হোম" subtitle="আজকের পড়াশোনা গুছিয়ে শুরু হোক 🌱"/>
    <Card style={styles.welcome}><Text style={{fontSize:13,color:"#E9FFF0"}}>স্বাগতম!</Text><Text style={{fontSize:22,fontWeight:"900",color:"#FFFFFF",marginTop:5}}>লক্ষ্যে পৌঁছাও, এক ধাপ করে।</Text><Text style={{fontSize:12,color:"#E4F8EB",marginTop:6}}>তোমার সিলেবাসের অগ্রগতি দেখে নাও।</Text></Card>
    <View style={styles.statGrid}>
      {[["পরীক্ষা",exams.length,"📝",colors.mint],["বিষয়",subjects.length,"📘",colors.blue],["মোট টপিক",total,"📚",colors.lavender],["সম্পন্ন",done,"✅",colors.yellow]].map(x=><Card key={String(x[0])} style={[styles.statCard,{backgroundColor:x[3] as string}]}><Text style={{fontSize:20}}>{x[2]}</Text><Text style={styles.statNumber}>{x[1]}</Text><Text style={styles.statLabel}>{x[0]}</Text></Card>)}
    </View>
    <Card><View style={styles.rowBetween}><View><Text style={styles.cardTitle}>সামগ্রিক অগ্রগতি</Text><Text style={styles.muted}>{remaining}টি টপিক এখনো বাকি</Text></View><ProgressRing value={percent}/></View><ProgressBar value={percent}/><Text style={styles.percentText}>{done} / {total}টি টপিক সম্পন্ন</Text></Card>
    <View style={styles.rowBetween}><Text style={styles.sectionTitle}>আমার পরীক্ষাসমূহ</Text><TouchableOpacity onPress={()=>openAdd("exam")}><Text style={styles.link}>+ পরীক্ষা যোগ</Text></TouchableOpacity></View>
    {exams.length===0?<Card style={styles.empty}><Text style={{fontSize:28}}>🗂️</Text><Text style={styles.cardTitle}>এখনো কোনো পরীক্ষা যোগ করা হয়নি</Text><Text style={styles.muted}>শুরু করতে প্রথম পরীক্ষাটি যোগ করুন।</Text><Button title="+ পরীক্ষা যোগ করুন" onPress={()=>openAdd("exam")}/></Card>:
      exams.map((e,i)=>{const st=examStats(e.id);return <TouchableOpacity key={e.id} onPress={()=>{setSelectedExam(e);setSelectedSubject(null);setSelectedChapter(null);setTab("সিলেবাস");}}><Card style={styles.examCard}><View style={styles.rowBetween}><View style={{flex:1}}><Text style={styles.cardTitle}>{e.name}</Text><Text style={styles.muted}>{e.date?`পরীক্ষার তারিখ: ${e.date}`:"তারিখ নির্ধারণ করা হয়নি"}</Text></View><View style={styles.actions}><TouchableOpacity onPress={()=>openAdd("exam",undefined,e)}><Text style={styles.action}>✎</Text></TouchableOpacity><TouchableOpacity onPress={()=>remove("exam",e.id)}><Text style={[styles.action,{color:"#D46A6A"}]}>⌫</Text></TouchableOpacity></View></View><View style={styles.rowBetween}><Text style={styles.muted}>{st.done}/{st.total} টপিক সম্পন্ন</Text><Text style={styles.percentText}>{st.percent}%</Text></View><ProgressBar value={st.percent} color={[colors.green,"#63A9D9","#9B82D8","#D6A747"][i%4]}/></Card></TouchableOpacity>})}
  </ScrollView>;

  const syllabus=()=> <View style={{flex:1}}>
    {!selectedExam ? <ScrollView contentContainerStyle={{paddingBottom:20}}><Header title="সিলেবাস" subtitle="পরীক্ষা বেছে নিয়ে সিলেবাস সাজাও"/>{exams.length===0?<Card style={styles.empty}><Text style={{fontSize:30}}>📖</Text><Text style={styles.cardTitle}>প্রথমে একটি পরীক্ষা যোগ করুন</Text><Button title="+ পরীক্ষা যোগ করুন" onPress={()=>openAdd("exam")}/></Card>:exams.map(e=>{const st=examStats(e.id);return <TouchableOpacity key={e.id} onPress={()=>setSelectedExam(e)}><Card><View style={styles.rowBetween}><Text style={styles.cardTitle}>{e.name}</Text><Text style={styles.link}>খুলুন ›</Text></View><Text style={styles.muted}>{st.done}/{st.total} টপিক · {st.percent}% সম্পন্ন</Text><ProgressBar value={st.percent}/></Card></TouchableOpacity>})}</ScrollView>:
    !selectedSubject ? <ScrollView contentContainerStyle={{paddingBottom:20}}>{topBar(selectedExam.name,()=>setSelectedExam(null))}<View style={styles.rowBetween}><Text style={styles.sectionTitle}>বিষয়সমূহ</Text><TouchableOpacity onPress={()=>openAdd("subject",selectedExam.id)}><Text style={styles.link}>+ বিষয় যোগ</Text></TouchableOpacity></View>{subjects.filter(s=>s.exam_id===selectedExam.id).length===0?<Card style={styles.empty}><Text style={styles.muted}>এই পরীক্ষায় এখনো কোনো বিষয় নেই।</Text><Button title="+ বিষয় যোগ করুন" onPress={()=>openAdd("subject",selectedExam.id)}/></Card>:subjects.filter(s=>s.exam_id===selectedExam.id).map(s=>{const st=subjectStats(s.id);return <TouchableOpacity key={s.id} onPress={()=>setSelectedSubject(s)}><Card style={{backgroundColor:palette[s.color%palette.length]}}><View style={styles.rowBetween}><Text style={styles.cardTitle}>{s.name}</Text><Text style={styles.link}>খুলুন ›</Text></View><Text style={styles.muted}>{st.done}/{st.total} টপিক সম্পন্ন</Text><ProgressBar value={st.percent}/><View style={styles.actions}><TouchableOpacity onPress={()=>openAdd("subject",undefined,s)}><Text style={styles.action}>✎ সম্পাদনা</Text></TouchableOpacity><TouchableOpacity onPress={()=>remove("subject",s.id)}><Text style={[styles.action,{color:"#C45C5C"}]}>⌫ মুছুন</Text></TouchableOpacity></View></Card></TouchableOpacity>})}</ScrollView>:
    !selectedChapter ? <ScrollView contentContainerStyle={{paddingBottom:20}}>{topBar(selectedSubject.name,()=>setSelectedSubject(null))}<View style={styles.rowBetween}><Text style={styles.sectionTitle}>অধ্যায়সমূহ</Text><TouchableOpacity onPress={()=>openAdd("chapter",selectedSubject.id)}><Text style={styles.link}>+ অধ্যায় যোগ</Text></TouchableOpacity></View>{chapters.filter(c=>c.subject_id===selectedSubject.id).map(c=><TouchableOpacity key={c.id} onPress={()=>setSelectedChapter(c)}><Card><View style={styles.rowBetween}><Text style={styles.cardTitle}>{c.name}</Text><Text style={styles.link}>টপিক দেখুন ›</Text></View><Text style={styles.muted}>{topics.filter(t=>t.chapter_id===c.id&&t.done===1).length}/{topics.filter(t=>t.chapter_id===c.id).length} সম্পন্ন</Text><View style={styles.actions}><TouchableOpacity onPress={()=>openAdd("chapter",undefined,c)}><Text style={styles.action}>✎ সম্পাদনা</Text></TouchableOpacity><TouchableOpacity onPress={()=>remove("chapter",c.id)}><Text style={[styles.action,{color:"#C45C5C"}]}>⌫ মুছুন</Text></TouchableOpacity></View></Card></TouchableOpacity>)}{chapters.filter(c=>c.subject_id===selectedSubject.id).length===0&&<Card style={styles.empty}><Text style={styles.muted}>এখনো কোনো অধ্যায় যোগ করা হয়নি।</Text><Button title="+ অধ্যায় যোগ করুন" onPress={()=>openAdd("chapter",selectedSubject.id)}/></Card>}</ScrollView>:
    <View style={{flex:1}}>{topBar(selectedChapter.name,()=>setSelectedChapter(null))}<View style={styles.rowBetween}><Text style={styles.sectionTitle}>টপিকসমূহ</Text><TouchableOpacity onPress={()=>openAdd("topic",selectedChapter.id)}><Text style={styles.link}>+ টপিক যোগ</Text></TouchableOpacity></View><ScrollView contentContainerStyle={{paddingBottom:20}}>{topics.filter(t=>t.chapter_id===selectedChapter.id).map(t=><Card key={t.id} style={styles.topicCard}><TouchableOpacity onPress={()=>toggleTopic(t)} style={styles.topicRow}><View style={[styles.checkbox,t.done===1&&styles.checked]}>{t.done===1?<Text style={{color:"#FFF",fontWeight:"900"}}>✓</Text>:null}</View><Text style={[styles.topicName,t.done===1&&{textDecorationLine:"line-through",color:"#93A49A"}]}>{t.name}</Text></TouchableOpacity><View style={styles.actions}><TouchableOpacity onPress={()=>openAdd("topic",undefined,t)}><Text style={styles.action}>✎ সম্পাদনা</Text></TouchableOpacity><TouchableOpacity onPress={()=>remove("topic",t.id)}><Text style={[styles.action,{color:"#C45C5C"}]}>⌫ মুছুন</Text></TouchableOpacity></View></Card>)}{topics.filter(t=>t.chapter_id===selectedChapter.id).length===0&&<Card style={styles.empty}><Text style={styles.muted}>এই অধ্যায়ে এখনো কোনো টপিক নেই।</Text><Button title="+ টপিক যোগ করুন" onPress={()=>openAdd("topic",selectedChapter.id)}/></Card>}</ScrollView></View>}
  </View>;

  const progress=()=> <ScrollView contentContainerStyle={{paddingBottom:20}}><Header title="অগ্রগতি" subtitle="তোমার পড়াশোনার হিসাব এক নজরে"/><Card style={{alignItems:"center",paddingVertical:22}}><ProgressRing value={percent} size={142}/><Text style={[styles.cardTitle,{marginTop:12}]}>সামগ্রিক সিলেবাস সম্পন্ন</Text><Text style={styles.muted}>{done}টি সম্পন্ন · {remaining}টি বাকি · মোট {total}টি</Text></Card><View style={styles.statGrid}><Card style={[styles.statCard,{backgroundColor:colors.mint}]}><Text style={styles.statNumber}>{done}</Text><Text style={styles.statLabel}>সম্পন্ন টপিক</Text></Card><Card style={[styles.statCard,{backgroundColor:colors.yellow}]}><Text style={styles.statNumber}>{remaining}</Text><Text style={styles.statLabel}>বাকি টপিক</Text></Card></View><Text style={styles.sectionTitle}>বিষয়ভিত্তিক অগ্রগতি</Text>{subjects.map((s,i)=>{const st=subjectStats(s.id);return <Card key={s.id}><View style={styles.rowBetween}><Text style={styles.cardTitle}>{s.name}</Text><Text style={styles.percentText}>{st.percent}%</Text></View><Text style={styles.muted}>{st.done}/{st.total} টপিক সম্পন্ন</Text><ProgressBar value={st.percent} color={["#48A878","#65A9D8","#A28BDB","#D8B24E","#D98B9B"][i%5]}/></Card>})}<Text style={styles.sectionTitle}>পরীক্ষাভিত্তিক অগ্রগতি</Text>{exams.map(e=>{const st=examStats(e.id);return <Card key={e.id}><View style={styles.rowBetween}><Text style={styles.cardTitle}>{e.name}</Text><Text style={styles.percentText}>{st.percent}%</Text></View><Text style={styles.muted}>{st.done}/{st.total} টপিক সম্পন্ন</Text><ProgressBar value={st.percent}/></Card>})}{subjects.length===0&&<Card style={styles.empty}><Text style={styles.muted}>অগ্রগতি দেখতে আগে পরীক্ষা ও টপিক যোগ করুন।</Text></Card>}</ScrollView>;

  const settings=()=> <ScrollView contentContainerStyle={{paddingBottom:20}}><Header title="সেটিংস" subtitle="তথ্য ও অ্যাপ ব্যবস্থাপনা"/><Card><Text style={styles.cardTitle}>তথ্য সংরক্ষণ</Text><Text style={styles.muted}>তোমার পরীক্ষা, বিষয়, অধ্যায় ও টপিক ফোনের ভেতরে সংরক্ষিত থাকে। ইন্টারনেট প্রয়োজন নেই।</Text></Card><Card><Text style={styles.cardTitle}>ব্যাকআপ ও পুনরুদ্ধার</Text><Text style={styles.muted}>তথ্যের একটি ব্যাকআপ ফাইল তৈরি করে নিরাপদে রেখে দিতে পারো।</Text><Button title="⬇ ব্যাকআপ তৈরি করুন" onPress={exportBackup}/><Button title="⬆ ব্যাকআপ পুনরুদ্ধার" light onPress={importBackup}/></Card><Card><Text style={styles.cardTitle}>StudyTrack সম্পর্কে</Text><Text style={styles.muted}>সংস্করণ ১.০.০{"\n"}পড়াশোনাকে পরিকল্পিত ও সহজ করার ছোট্ট সহকারী। 🌿</Text></Card></ScrollView>;

  if(!ready)return <SafeAreaView style={styles.loading}><ActivityIndicator color={colors.green} size="large"/><Text style={styles.muted}>StudyTrack প্রস্তুত হচ্ছে...</Text></SafeAreaView>;
  return <SafeAreaView style={styles.safe}><StatusBar barStyle="dark-content" backgroundColor={colors.bg}/><View style={styles.container}>
    <View style={{flex:1}}>{tab==="হোম"?home():tab==="সিলেবাস"?syllabus():tab==="অগ্রগতি"?progress():settings()}</View>
    <View style={styles.nav}>{[["হোম","⌂"],["সিলেবাস","▤"],["অগ্রগতি","◔"],["সেটিংস","⚙"]].map(([name,icon])=><TouchableOpacity key={name} onPress={()=>{setTab(name);if(name!=="সিলেবাস"){setSelectedExam(null);setSelectedSubject(null);setSelectedChapter(null);}}} style={styles.navItem}><Text style={[styles.navIcon,{color:tab===name?colors.green:"#92A49A"}]}>{icon}</Text><Text style={[styles.navText,{color:tab===name?colors.green:"#92A49A",fontWeight:tab===name?"800":"500"}]}>{name}</Text></TouchableOpacity>)}</View>
  </View>
  <Modal visible={modal.visible} transparent animationType="fade" onRequestClose={()=>setModal({visible:false,kind:""})}>
    <KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":undefined} style={styles.modalBackdrop}><View style={styles.modalCard}><Text style={styles.modalTitle}>{modal.id?"তথ্য সম্পাদনা":modal.kind==="exam"?"নতুন পরীক্ষা":modal.kind==="subject"?"নতুন বিষয়":modal.kind==="chapter"?"নতুন অধ্যায়":"নতুন টপিক"}</Text><Text style={styles.label}>{modal.kind==="exam"?"পরীক্ষার নাম":modal.kind==="subject"?"বিষয়ের নাম":modal.kind==="chapter"?"অধ্যায়ের নাম":"টপিকের নাম"}</Text><TextInput value={field} onChangeText={setField} placeholder="এখানে লিখুন" placeholderTextColor="#A1B0A7" style={styles.textInput} autoFocus/><Text style={styles.label}>পরীক্ষার তারিখ (ঐচ্ছিক)</Text>{modal.kind==="exam"&&<TextInput value={dateField} onChangeText={setDateField} placeholder="যেমন: ২০২৭-০৪-১৫" placeholderTextColor="#A1B0A7" style={styles.textInput}/>}<View style={styles.modalActions}><TouchableOpacity onPress={()=>setModal({visible:false,kind:""})}><Text style={styles.cancel}>বাতিল</Text></TouchableOpacity><Button title="সংরক্ষণ" onPress={saveModal}/></View></View></KeyboardAvoidingView>
  </Modal>
  </SafeAreaView>;
}

const styles=StyleSheet.create({
 safe:{flex:1,backgroundColor:colors.bg},container:{flex:1,paddingHorizontal:17,paddingTop:10},
 loading:{flex:1,backgroundColor:colors.bg,alignItems:"center",justifyContent:"center",gap:12},
 header:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginBottom:17,paddingTop:5},
 appName:{fontSize:13,fontWeight:"900",letterSpacing:1,color:colors.green},pageTitle:{fontSize:27,fontWeight:"900",color:colors.text,marginTop:2},sub:{fontSize:12,color:colors.sub,marginTop:4},
 logo:{width:48,height:48,borderRadius:16,backgroundColor:colors.mint,alignItems:"center",justifyContent:"center"},
 card:{backgroundColor:colors.white,borderRadius:20,padding:16,marginBottom:12,borderWidth:1,borderColor:"#EDF3EE"},
 welcome:{backgroundColor:"#55A979",borderWidth:0,padding:20,marginBottom:14},
 statGrid:{flexDirection:"row",flexWrap:"wrap",gap:10,marginBottom:5},
 statCard:{width:"48%",minHeight:105,justifyContent:"center",backgroundColor:colors.mint,marginBottom:0},
 statNumber:{fontSize:25,fontWeight:"900",color:colors.text,marginTop:5},statLabel:{fontSize:12,color:colors.sub,marginTop:1},
 rowBetween:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",gap:8},
 cardTitle:{fontSize:16,fontWeight:"800",color:colors.text},muted:{fontSize:12,color:colors.sub,marginTop:5},
 track:{height:9,backgroundColor:"#EAF2EC",borderRadius:20,overflow:"hidden",marginTop:12},
 fill:{height:9,borderRadius:20},percentText:{fontSize:12,fontWeight:"900",color:colors.green,marginTop:8},
 sectionTitle:{fontSize:18,fontWeight:"900",color:colors.text,marginTop:13,marginBottom:10},
 link:{fontSize:13,fontWeight:"800",color:colors.green},examCard:{padding:16},
 actions:{flexDirection:"row",gap:18,marginTop:11},action:{fontSize:12,color:colors.green,fontWeight:"700"},
 empty:{alignItems:"center",paddingVertical:24},button:{backgroundColor:colors.green,borderRadius:13,paddingVertical:12,paddingHorizontal:17,alignItems:"center",alignSelf:"flex-start",marginTop:13},
 buttonLight:{backgroundColor:colors.mint,borderWidth:1,borderColor:"#D3EBDD"},buttonText:{color:"#FFFFFF",fontSize:13,fontWeight:"800"},
 subHeader:{paddingVertical:12,marginBottom:5},back:{color:colors.green,fontSize:14,fontWeight:"800"},subTitle:{fontSize:23,fontWeight:"900",color:colors.text,marginTop:8},
 topicCard:{paddingVertical:13},topicRow:{flexDirection:"row",alignItems:"center",gap:12},checkbox:{width:24,height:24,borderRadius:8,borderWidth:2,borderColor:"#A9C5B2",alignItems:"center",justifyContent:"center"},checked:{backgroundColor:colors.green,borderColor:colors.green},topicName:{fontSize:15,color:colors.text,fontWeight:"600",flex:1},
 nav:{flexDirection:"row",justifyContent:"space-around",backgroundColor:"#FFFFFF",borderRadius:19,paddingVertical:9,marginTop:8,marginBottom:4,borderWidth:1,borderColor:colors.line},
 navItem:{alignItems:"center",gap:2,flex:1},navIcon:{fontSize:21},navText:{fontSize:10},
 modalBackdrop:{flex:1,backgroundColor:"#14271F88",justifyContent:"center",padding:22},modalCard:{backgroundColor:"#FFFFFF",borderRadius:23,padding:20},
 modalTitle:{fontSize:20,fontWeight:"900",color:colors.text,marginBottom:18},label:{fontSize:12,fontWeight:"800",color:colors.sub,marginBottom:7,marginTop:7},
 textInput:{backgroundColor:"#F5FAF6",borderWidth:1,borderColor:"#E0ECE3",borderRadius:12,paddingHorizontal:13,paddingVertical:12,fontSize:15,color:colors.text},
 modalActions:{flexDirection:"row",alignItems:"center",justifyContent:"flex-end",gap:22,marginTop:17},cancel:{color:colors.sub,fontWeight:"800"}
});