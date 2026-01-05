import React, { useState, useMemo, useEffect } from 'react';
import { 
  PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer 
} from 'recharts';
import { 
  Clock, BarChart2, FileText, Plus, Trash2, 
  AlertTriangle, Briefcase, Calendar, Lock, Unlock, Cloud, Database 
} from 'lucide-react';

// --- Firebase Imports ---
import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  signInAnonymously, 
  signInWithCustomToken,
  onAuthStateChanged,
  User 
} from 'firebase/auth';
import { 
  getFirestore, 
  collection, 
  addDoc, 
  deleteDoc, 
  doc, 
  onSnapshot, 
  query, 
  serverTimestamp 
} from 'firebase/firestore';

// --- Type Definitions ---
type Employee = '芸芳' | '詩旻' | '鋆慈' | '新聘薪酬專員';
type Frequency = '每日' | '每週' | '每月' | '每季' | '年度' | '單次紀錄';

interface TaskLog {
  id: string;
  date?: string; 
  employee: Employee;
  category: string;
  taskName: string;
  hours: number;
  frequency: Frequency; 
  createdAt?: any;
}

// --- Initial Data for Import ---
const INITIAL_TASKS_TEMPLATE: Omit<TaskLog, 'id'>[] = [
  { employee: '新聘薪酬專員', category: '薪資考勤', taskName: '全公司薪資結算(含加班費)', hours: 16, frequency: '每月' },
  { employee: '新聘薪酬專員', category: '薪資考勤', taskName: '考勤異常監控與排班審查', hours: 5, frequency: '每週' },
  { employee: '新聘薪酬專員', category: '保險作業', taskName: '勞健保加退保與二代健保', hours: 3, frequency: '每週' },
  { employee: '新聘薪酬專員', category: 'IPO內控', taskName: '薪資底稿製作與查核', hours: 8, frequency: '每月' },
  { employee: '芸芳', category: '人才招募', taskName: '履歷篩選與電話初試', hours: 10, frequency: '每週' },
  { employee: '芸芳', category: '人才招募', taskName: '實體面試與接待', hours: 8, frequency: '每週' },
  { employee: '芸芳', category: '招募行政', taskName: '招募管道維護與職缺更新', hours: 2, frequency: '每週' },
  { employee: '芸芳', category: '員工關係', taskName: '勞資會議與職災處理', hours: 4, frequency: '每月' },
  { employee: '詩旻', category: 'ESG專案', taskName: '數據收集與報告書撰寫', hours: 6, frequency: '每週' },
  { employee: '詩旻', category: '教育訓練', taskName: '課程規劃與講師聯繫', hours: 5, frequency: '每週' },
  { employee: '詩旻', category: '行政庶務', taskName: '訓練後勤(訂餐/借教室/簽到)', hours: 3, frequency: '每週' },
  { employee: '詩旻', category: '員工活動', taskName: '尾牙/家庭日/健檢籌備', hours: 4, frequency: '每月' },
  { employee: '鋆慈', category: '行政支援', taskName: '協助面試聯繫與發信', hours: 6, frequency: '每週' },
  { employee: '鋆慈', category: '行政支援', taskName: '協助培訓後勤庶務', hours: 4, frequency: '每週' },
  { employee: '鋆慈', category: '員工服務', taskName: '員工問題回答(總機)', hours: 5, frequency: '每週' },
  { employee: '鋆慈', category: '文管歸檔', taskName: '人事資料與IPO文件歸檔', hours: 4, frequency: '每週' },
];

// Color Mapping for Categories
const CATEGORY_COLORS: Record<string, string> = {
  '行政庶務': '#8884d8', 
  '行政支援': '#8884d8', 
  '招募行政': '#a78bfa', 
  '文管歸檔': '#c084fc', 
  '人才招募': '#0088FE', 
  '薪資考勤': '#00C49F', 
  '教育訓練': '#FFBB28', 
  'ESG專案': '#FF8042', 
  '員工關係': '#FF6B6B', 
  '保險作業': '#4ADE80', 
  'IPO內控': '#2DD4BF', 
  '員工服務': '#F472B6', 
  '請假/休假': '#9CA3AF', 
  '其他': '#D1D5DB'      
};

// --- Firebase Initialization ---
const firebaseConfig = JSON.parse(__firebase_config);
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';

const WorkloadAnalyzer = () => {
  const [activeTab, setActiveTab] = useState<'input' | 'dashboard'>('input');
  const [logs, setLogs] = useState<TaskLog[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  
  // Dashboard Auth State (UI Lock)
  const [passwordInput, setPasswordInput] = useState('');
  const [isDashboardAuthenticated, setIsDashboardAuthenticated] = useState(false);
  const [authError, setAuthError] = useState(false);

  // Form State
  const [newLog, setNewLog] = useState<Partial<TaskLog>>({
    date: new Date().toISOString().split('T')[0],
    employee: '芸芳',
    category: '行政庶務',
    hours: 1,
    frequency: '單次紀錄'
  });

  // --- Firebase Effects ---
  
  // 1. Authenticate with Firebase
  useEffect(() => {
    const initAuth = async () => {
      if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
        await signInWithCustomToken(auth, __initial_auth_token);
      } else {
        await signInAnonymously(auth);
      }
    };
    initAuth();
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });
    return () => unsubscribe();
  }, []);

  // 2. Subscribe to Data
  useEffect(() => {
    if (!user) return;

    // We use a public collection so everyone in the company (who has this app) can share data
    const q = query(
      collection(db, 'artifacts', appId, 'public', 'data', 'work_logs')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetchedLogs = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as TaskLog[];
      
      // Sort client-side by date desc, then by createdAt desc
      fetchedLogs.sort((a, b) => {
        const dateA = a.date || '0000-00-00';
        const dateB = b.date || '0000-00-00';
        if (dateA !== dateB) return dateB.localeCompare(dateA);
        return (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0);
      });

      setLogs(fetchedLogs);
      setIsLoading(false);
    }, (error) => {
      console.error("Error fetching logs:", error);
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, [user]);


  // --- Calculations ---
  
  const getMonthlyHours = (hours: number, freq: Frequency) => {
    switch (freq) {
      case '每日': return hours * 20;
      case '每週': return hours * 4;
      case '每月': return hours;
      case '每季': return hours / 3;
      case '年度': return hours / 12;
      case '單次紀錄': return hours; 
      default: return 0;
    }
  };

  const workloadData = useMemo(() => {
    const data: Record<string, number> = {};
    logs.forEach(log => {
      if (log.category === '請假/休假') return; 
      const monthly = getMonthlyHours(log.hours, log.frequency);
      data[log.employee] = (data[log.employee] || 0) + monthly;
    });
    
    return Object.keys(data).map(name => ({
      name,
      hours: Math.round(data[name]),
      utilization: Math.round((data[name] / 160) * 100)
    }));
  }, [logs]);

  const stackedData = useMemo(() => {
    const data: Record<string, Record<string, number>> = {};
    const categories = new Set<string>();

    ['芸芳', '詩旻', '鋆慈', '新聘薪酬專員'].forEach(emp => {
      data[emp] = { name: emp } as any;
    });

    logs.forEach(log => {
      const monthly = Math.round(getMonthlyHours(log.hours, log.frequency));
      if (!data[log.employee]) data[log.employee] = { name: log.employee } as any;
      
      data[log.employee][log.category] = (data[log.employee][log.category] || 0) + monthly;
      categories.add(log.category);
    });

    return {
      chartData: Object.values(data),
      uniqueCategories: Array.from(categories)
    };
  }, [logs]);

  const strategyVsAdmin = useMemo(() => {
    let adminHours = 0;
    let strategyHours = 0;
    const adminKeywords = ['行政', '後勤', '庶務', '歸檔', '聯繫', '訂餐', '總機', '簽到'];
    
    logs.forEach(log => {
      if (log.category === '請假/休假') return;
      const monthly = getMonthlyHours(log.hours, log.frequency);
      const isAdmin = adminKeywords.some(k => log.taskName.includes(k) || log.category.includes(k));
      if (isAdmin) adminHours += monthly;
      else strategyHours += monthly;
    });

    return [
      { name: '行政瑣事', value: Math.round(adminHours) },
      { name: '核心/策略業務', value: Math.round(strategyHours) }
    ];
  }, [logs]);

  // --- Handlers ---

  const handleAddLog = async () => {
    if (!user) return;
    if (!newLog.taskName && newLog.category !== '請假/休假') return;
    
    try {
      await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'work_logs'), {
        date: newLog.date,
        employee: newLog.employee,
        category: newLog.category || '其他',
        taskName: newLog.category === '請假/休假' && !newLog.taskName ? '休假' : newLog.taskName || '',
        hours: Number(newLog.hours),
        frequency: '單次紀錄',
        createdAt: serverTimestamp()
      });
      
      // Reset form (keep employee and date for convenience)
      setNewLog(prev => ({ 
        ...prev, 
        taskName: '', 
        hours: 1, 
        category: '行政庶務' 
      }));
    } catch (error) {
      console.error("Error adding document: ", error);
      alert("儲存失敗，請檢查網路連線");
    }
  };

  const handleDeleteLog = async (id: string) => {
    if (!user) return;
    if (confirm('確定要刪除這筆紀錄嗎？')) {
      try {
        await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'work_logs', id));
      } catch (error) {
        console.error("Error deleting document: ", error);
      }
    }
  };

  const handleImportDefaults = async () => {
    if (!user) return;
    if (!confirm('確定要匯入預設的提案資料嗎？這會新增多筆紀錄。')) return;
    
    setIsLoading(true);
    const batchPromises = INITIAL_TASKS_TEMPLATE.map(task => 
      addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'work_logs'), {
        ...task,
        date: new Date().toISOString().split('T')[0], // Set import date to today
        createdAt: serverTimestamp()
      })
    );
    
    try {
      await Promise.all(batchPromises);
      alert('匯入完成！');
    } catch (error) {
      console.error("Error importing defaults: ", error);
      alert("匯入失敗");
    } finally {
      setIsLoading(false);
    }
  };

  // Dashboard Auth Handlers
  const handleDashboardLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordInput === 'd25773388') {
      setIsDashboardAuthenticated(true);
      setAuthError(false);
    } else {
      setAuthError(true);
    }
  };

  const handleDashboardLogout = () => {
    setIsDashboardAuthenticated(false);
    setPasswordInput('');
    setActiveTab('input');
  };

  return (
    <div className="min-h-screen bg-gray-50 text-gray-800 font-sans">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 shadow-sm sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Briefcase className="w-6 h-6 text-indigo-600" />
            <h1 className="text-xl font-bold text-gray-900">管理部人力工時日誌系統</h1>
            {isLoading && <span className="text-xs text-gray-400 flex items-center"><Cloud className="w-3 h-3 animate-pulse mr-1"/> 同步中...</span>}
          </div>
          <div className="flex items-center gap-4">
             {isDashboardAuthenticated && (
               <button onClick={handleDashboardLogout} className="text-xs text-gray-500 hover:text-red-500 flex items-center gap-1">
                 <Lock className="w-3 h-3" /> 登出管理者
               </button>
             )}
            <div className="flex bg-gray-100 p-1 rounded-lg">
              <button
                onClick={() => setActiveTab('input')}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-all ${
                  activeTab === 'input' ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                每日工時登打
              </button>
              <button
                onClick={() => setActiveTab('dashboard')}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-all flex items-center gap-1 ${
                  activeTab === 'dashboard' ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                {activeTab !== 'dashboard' && !isDashboardAuthenticated && <Lock className="w-3 h-3" />}
                分析儀表板
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        
        {/* --- DASHBOARD VIEW (PROTECTED) --- */}
        {activeTab === 'dashboard' && (
          <>
            {!isDashboardAuthenticated ? (
              <div className="flex flex-col items-center justify-center h-[60vh]">
                <div className="bg-white p-8 rounded-xl shadow-lg border border-gray-100 w-full max-w-md text-center">
                  <div className="w-16 h-16 bg-indigo-100 rounded-full flex items-center justify-center mx-auto mb-6">
                    <Lock className="w-8 h-8 text-indigo-600" />
                  </div>
                  <h2 className="text-2xl font-bold text-gray-900 mb-2">管理者權限驗證</h2>
                  <p className="text-gray-500 mb-6">請輸入管理密碼以查看人力分析數據</p>
                  
                  <form onSubmit={handleDashboardLogin} className="space-y-4">
                    <input
                      type="password"
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder="請輸入密碼"
                      className="w-full px-4 py-3 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all"
                    />
                    {authError && <p className="text-red-500 text-sm font-medium">密碼錯誤，請重新輸入</p>}
                    <button
                      type="submit"
                      className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 px-4 rounded-lg transition-colors flex items-center justify-center gap-2"
                    >
                      <Unlock className="w-4 h-4" /> 解鎖儀表板
                    </button>
                  </form>
                </div>
              </div>
            ) : (
              // Authenticated Dashboard Content
              <div className="space-y-6 animate-fade-in">
                 {/* Top Cards */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-gray-500 text-sm font-medium">總計有效工時</h3>
                      <Clock className="w-5 h-5 text-indigo-500" />
                    </div>
                    <div className="text-3xl font-bold text-gray-900">
                      {Math.round(workloadData.reduce((acc, curr) => acc + curr.hours, 0))} <span className="text-sm font-normal text-gray-500">小時</span>
                    </div>
                    <p className="text-xs text-gray-400 mt-2">不含請假時數</p>
                  </div>

                  <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-gray-500 text-sm font-medium">最高負荷人員</h3>
                      <AlertTriangle className="w-5 h-5 text-orange-500" />
                    </div>
                    {(() => {
                      const max = [...workloadData].sort((a, b) => b.hours - a.hours)[0];
                      return (
                        <>
                          <div className="text-3xl font-bold text-gray-900">{max?.name || '無資料'}</div>
                          <div className="text-sm text-orange-600 mt-2 font-medium">
                            有效產能: {max?.hours} 小時
                          </div>
                        </>
                      );
                    })()}
                  </div>

                  <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-gray-500 text-sm font-medium">行政/雜務佔比</h3>
                      <FileText className="w-5 h-5 text-green-500" />
                    </div>
                    {(() => {
                      const total = strategyVsAdmin.reduce((acc, curr) => acc + curr.value, 0);
                      const admin = strategyVsAdmin.find(i => i.name.includes('行政'))?.value || 0;
                      const rate = total ? Math.round((admin/total)*100) : 0;
                      return (
                        <>
                          <div className="text-3xl font-bold text-gray-900">{rate}%</div>
                          <p className="text-xs text-gray-400 mt-2">目標應降至 20% 以下</p>
                        </>
                      )
                    })()}
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Workload Chart (Left) */}
                  <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
                    <h3 className="text-lg font-bold text-gray-800 mb-6 flex items-center">
                      <BarChart2 className="w-5 h-5 mr-2" />
                      人員有效產能負荷 (不含休假)
                    </h3>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={workloadData} layout="vertical" margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                          <CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={true} />
                          <XAxis type="number" />
                          <YAxis dataKey="name" type="category" width={100} />
                          <Tooltip formatter={(value: number) => [`${value} 小時`, '有效工時']} />
                          <Legend />
                          <Bar dataKey="hours" name="月工作時數" fill="#6366f1" radius={[0, 4, 4, 0]}>
                            {workloadData.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={entry.hours > 170 ? '#ef4444' : '#6366f1'} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Individual Stacked Chart (Right) */}
                  <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
                    <h3 className="text-lg font-bold text-gray-800 mb-6 flex items-center">
                      <PieChart className="w-5 h-5 mr-2" />
                      各員工作性質分佈 (堆疊圖)
                    </h3>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={stackedData.chartData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="name" />
                          <YAxis />
                          <Tooltip cursor={{fill: 'transparent'}} />
                          <Legend />
                          {stackedData.uniqueCategories.map((category, index) => (
                            <Bar 
                              key={category} 
                              dataKey={category} 
                              stackId="a" 
                              fill={CATEGORY_COLORS[category] || '#D1D5DB'} 
                            />
                          ))}
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="text-center text-sm text-gray-500 mt-2">
                      灰色區塊代表「請假/休假」，不計入產能計算
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* --- DATA ENTRY VIEW (DAILY LOG) --- */}
        {activeTab === 'input' && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="p-6 border-b border-gray-100 bg-indigo-50 flex justify-between items-center">
              <div>
                <h2 className="text-lg font-semibold text-indigo-900">每日工時日誌</h2>
                <p className="text-sm text-indigo-600 mt-1">請確實填寫當日工作內容與時數。</p>
              </div>
              <div className="flex items-center gap-2">
                 {logs.length === 0 && !isLoading && (
                   <button 
                    onClick={handleImportDefaults}
                    className="flex items-center gap-1 text-xs bg-white text-indigo-600 px-3 py-1 rounded-full border border-indigo-200 hover:bg-indigo-50 shadow-sm"
                   >
                     <Database className="w-3 h-3" /> 匯入預設提案資料
                   </button>
                 )}
                 <div className="text-indigo-400 bg-white px-3 py-1 rounded-full text-xs font-mono shadow-sm">
                    Cloud Connected
                 </div>
              </div>
            </div>
            
            {/* Input Form */}
            <div className="p-6 grid grid-cols-1 md:grid-cols-12 gap-4 bg-white border-b border-gray-200 items-end">
              <div className="md:col-span-2">
                 <label className="block text-xs font-medium text-gray-700 mb-1">日期</label>
                 <div className="relative">
                   <Calendar className="w-4 h-4 absolute left-2 top-2.5 text-gray-400" />
                   <input 
                    type="date"
                    value={newLog.date}
                    onChange={e => setNewLog({...newLog, date: e.target.value})}
                    className="w-full pl-8 rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm p-2 border"
                   />
                 </div>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-gray-700 mb-1">人員</label>
                <select 
                  value={newLog.employee} 
                  onChange={e => setNewLog({...newLog, employee: e.target.value as Employee})}
                  className="w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm p-2 border"
                >
                  <option value="新聘薪酬專員">新聘薪酬專員</option>
                  <option value="芸芳">芸芳 (招募)</option>
                  <option value="詩旻">詩旻 (永續/培訓)</option>
                  <option value="鋆慈">鋆慈 (行政)</option>
                </select>
              </div>
              
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-gray-700 mb-1">類別</label>
                 <select 
                  value={newLog.category} 
                  onChange={e => setNewLog({...newLog, category: e.target.value})}
                  className="w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm p-2 border"
                >
                  <option value="行政庶務">行政庶務</option>
                  <option value="人才招募">人才招募</option>
                  <option value="薪資考勤">薪資考勤</option>
                  <option value="教育訓練">教育訓練</option>
                  <option value="ESG專案">ESG專案</option>
                  <option value="員工關係">員工關係</option>
                  <option value="IPO內控">IPO內控</option>
                  <option value="員工服務">員工服務</option>
                  <option value="文管歸檔">文管歸檔</option>
                  <option value="保險作業">保險作業</option>
                  <option value="請假/休假">請假/休假 (Leave)</option>
                  <option value="其他">其他</option>
                </select>
              </div>

              <div className="md:col-span-4">
                <label className="block text-xs font-medium text-gray-700 mb-1">工作內容描述</label>
                <input 
                  type="text" 
                  placeholder={newLog.category === '請假/休假' ? "可空白，或註明假別" : "例如：整理11月加班申請單"}
                  value={newLog.taskName} 
                  onChange={e => setNewLog({...newLog, taskName: e.target.value})}
                  className="w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm p-2 border"
                />
              </div>

              <div className="md:col-span-2 flex gap-2">
                <div className="w-full">
                   <label className="block text-xs font-medium text-gray-700 mb-1">時數</label>
                   <input 
                    type="number" 
                    min="0.5" step="0.5"
                    value={newLog.hours} 
                    onChange={e => setNewLog({...newLog, hours: parseFloat(e.target.value)})}
                    className="w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm p-2 border"
                  />
                </div>
                <button 
                  onClick={handleAddLog}
                  disabled={isLoading}
                  className="bg-indigo-600 text-white p-2 rounded-md hover:bg-indigo-700 disabled:opacity-50 flex-shrink-0 h-[38px] w-[38px] flex items-center justify-center self-end"
                >
                  <Plus className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* List Table */}
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">日期/狀態</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">人員</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">類別</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">工作任務</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">時數</th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">刪除</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {logs.length === 0 ? (
                     <tr>
                       <td colSpan={6} className="px-6 py-12 text-center text-gray-400">
                         {isLoading ? "載入資料中..." : "目前沒有資料，請新增工時或使用上方「匯入」按鈕"}
                       </td>
                     </tr>
                  ) : (
                    logs.map((log) => (
                      <tr key={log.id} className={`hover:bg-gray-50 ${log.category === '請假/休假' ? 'bg-gray-50' : ''}`}>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {log.date ? (
                            <span className="flex items-center gap-1 text-indigo-600 font-medium">
                              <Calendar className="w-3 h-3" /> {log.date}
                            </span>
                          ) : (
                             <span className="px-2 py-0.5 rounded text-xs bg-gray-100 text-gray-500 border border-gray-200">
                               預估規劃
                             </span>
                          )}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">{log.employee}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          <span 
                            className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full"
                            style={{ 
                              backgroundColor: log.category === '請假/休假' ? '#F3F4F6' : '#EFF6FF', 
                              color: log.category === '請假/休假' ? '#6B7280' : '#1E40AF' 
                            }}
                          >
                            {log.category}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{log.taskName}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-gray-700">
                          {log.hours} hr
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                          <button onClick={() => handleDeleteLog(log.id)} className="text-red-400 hover:text-red-600 transition-colors">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default WorkloadAnalyzer;
