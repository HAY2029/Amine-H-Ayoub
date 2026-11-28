import { useState, useRef, useEffect, useMemo } from "react";
import { Search, Play, Pause, Volume2, SkipBack, SkipForward, AlertCircle } from "lucide-react";
import { Link } from "react-router-dom";
import { getAllSurahs } from "../data/quranData";
import { getFallbackAudioUrl } from "../data/audioUrls";

const QuranViewer = () => {
  const surahs = getAllSurahs();
  const [selectedSurah, setSelectedSurah] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [fontSize, setFontSize] = useState(24);
  const [audioError, setAudioError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  const filteredSurahs = useMemo(() => {
    return surahs.filter(s =>
      s.name.includes(searchQuery) ||
      s.number.toString().includes(searchQuery)
    );
  }, [surahs, searchQuery]);

  const currentSurah = surahs.find(s => s.number === selectedSurah);
  // مسار الصوت — دائماً من سيرفر التطبيق (Hugging Face)
  const audioUrl = getFallbackAudioUrl(selectedSurah);

  // تحديث الصوت عند تغيير السورة
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.src = audioUrl;
      audioRef.current.load();
      setCurrentTime(0);
      setAudioError(null);
      setIsPlaying(false);
    }
  }, [selectedSurah, audioUrl]);

  const togglePlay = async () => {
    if (!audioRef.current) return;
    try {
      setAudioError(null);
      if (isPlaying) {
        audioRef.current.pause();
        setIsPlaying(false);
      } else {
        await audioRef.current.play();
        setIsPlaying(true);
      }
    } catch (error) {
      setAudioError("خطأ في التشغيل");
      setIsPlaying(false);
    }
  };

  const handlePrevious = () => {
    if (selectedSurah > 1) {
      setSelectedSurah(selectedSurah - 1);
      setIsPlaying(false);
    }
  };

  const handleNext = () => {
    if (selectedSurah < surahs.length) {
      setSelectedSurah(selectedSurah + 1);
      setIsPlaying(false);
    }
  };

  const formatTime = (time: number) => {
    if (!isFinite(time)) return "0:00";
    const minutes = Math.floor(time / 60);
    const seconds = Math.floor(time % 60);
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  return (
    <div className="min-h-screen page-nour text-foreground" dir="rtl">
      <header className="bg-card border-b border-border p-4 sticky top-0 z-50 shadow-soft">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <h1 className="text-2xl md:text-3xl font-bold text-gradient-gold">القرآن الكريم</h1>
          <Link
            to="/upload"
            aria-label="الذهاب إلى صفحة رفع الملفات"
            title="رفع صوت وصور"
            className="px-4 py-2 btn-gold rounded-lg text-sm font-bold transition"
          >
            رفع
          </Link>
        </div>
      </header>

      <div className="max-w-7xl mx-auto p-4 grid grid-cols-1 md:grid-cols-5 gap-4">
        <div className="md:col-span-1 card-nour rounded-xl overflow-hidden flex flex-col max-h-96 md:max-h-full">
          <div className="p-4 border-b border-border">
            <h2 className="text-lg font-bold text-foreground mb-3">السور</h2>
            <div className="relative">
              <Search className="absolute right-3 top-3 w-4 h-4 text-muted-foreground" />
              <input
                type="text"
                placeholder="ابحث عن سورة..."
                aria-label="البحث عن سورة"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-3 pr-10 py-2 bg-secondary border border-border rounded-lg text-secondary-foreground text-sm focus:outline-none focus:border-accent"
              />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto space-y-1 p-2">
            {filteredSurahs.map((surah) => (
              <button
                key={surah.number}
                onClick={() => {
                  setSelectedSurah(surah.number);
                  setIsPlaying(false);
                }}
                className={`w-full text-right px-3 py-2 rounded-lg transition text-sm ${
                  selectedSurah === surah.number
                    ? "bg-accent text-accent-foreground"
                    : "bg-secondary text-secondary-foreground hover:brightness-95"
                }`}
              >
                <div className="flex justify-between items-center">
                  <span className="font-medium">{surah.name}</span>
                  <span className="opacity-70 text-xs">{surah.number}</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="md:col-span-4 space-y-4">
          <div className="card-nour rounded-xl overflow-hidden flex flex-col animate-fade-up">
            <div className="bg-muted border-b border-border p-4 md:p-6 text-center">
              <h1 className="text-2xl md:text-3xl font-bold text-gradient-gold">سورة {currentSurah?.name}</h1>
              <p className="text-muted-foreground text-sm mt-1">عدد الآيات: {currentSurah?.ayahCount}</p>
            </div>

            <div className="flex-1 overflow-y-auto p-6 md:p-8 text-center min-h-64">
              <div style={{ fontSize: `${fontSize}px` }} className="leading-relaxed text-foreground font-quran">
                <p className="text-accent mb-6">بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ</p>
                <p className="text-muted-foreground">[نص السورة {currentSurah?.name}]</p>
              </div>
            </div>

            <div className="border-t border-border p-4 flex items-center justify-center gap-2">
              <button
                onClick={() => setFontSize(Math.max(16, fontSize - 2))}
                aria-label="تصغير حجم النص"
                title="تصغير حجم النص"
                className="px-3 py-1 bg-secondary text-secondary-foreground hover:brightness-95 rounded text-sm"
              >
                −
              </button>
              <span className="text-sm text-muted-foreground min-w-12" aria-live="polite">{fontSize}px</span>
              <button
                onClick={() => setFontSize(Math.min(32, fontSize + 2))}
                aria-label="تكبير حجم النص"
                title="تكبير حجم النص"
                className="px-3 py-1 bg-secondary text-secondary-foreground hover:brightness-95 rounded text-sm"
              >
                +
              </button>
            </div>
          </div>

          <div className="card-nour rounded-xl p-6">
            <audio
              ref={audioRef}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
              onEnded={() => setIsPlaying(false)}
              onError={(e) => {
                console.error("Audio error:", e.currentTarget.error);
                setAudioError(`خطأ: ${e.currentTarget.error?.message || "تحميل الصوت"}`);
                setIsPlaying(false);
              }}
              crossOrigin="use-credentials"
              preload="auto"
              controlsList="nodownload"
            />

            {audioError && (
              <div className="mb-4 p-3 bg-destructive/10 border border-destructive/40 rounded-lg flex items-center gap-2">
                <AlertCircle className="w-5 h-5 text-destructive flex-shrink-0" />
                <div>
                  <p className="text-destructive text-sm">{audioError}</p>
                  <p className="text-destructive/80 text-xs">الملف: {audioUrl}</p>
                </div>
              </div>
            )}

            <div className="flex justify-center mb-6">
              <button
                onClick={togglePlay}
                aria-label={isPlaying ? "إيقاف التشغيل" : "تشغيل السورة"}
                title={isPlaying ? "إيقاف التشغيل" : "تشغيل السورة"}
                className="w-20 h-20 rounded-full bg-gradient-to-br from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 flex items-center justify-center shadow-lg"
              >
                {isPlaying ? (
                  <Pause className="w-10 h-10 text-white" />
                ) : (
                  <Play className="w-10 h-10 text-white ml-1" />
                )}
              </button>
            </div>

            <div className="space-y-2 mb-4">
              <input
                type="range"
                min="0"
                max={duration || 0}
                value={currentTime}
                onChange={(e) => {
                  if (audioRef.current) {
                    audioRef.current.currentTime = parseFloat(e.target.value);
                  }
                }}
                className="w-full accent-amber-500"
              />
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>{formatTime(currentTime)}</span>
                <span>{formatTime(duration)}</span>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <button
                onClick={handlePrevious}
                disabled={selectedSurah === 1}
                aria-label="السورة السابقة"
                title="السورة السابقة"
                className="p-2 hover:bg-secondary disabled:opacity-50 rounded-lg"
              >
                <SkipBack className="w-5 h-5" />
              </button>
              <button
                aria-label="التحكم بمستوى الصوت"
                title="التحكم بمستوى الصوت"
                className="p-2 hover:bg-secondary rounded-lg">
                <Volume2 className="w-5 h-5" />
              </button>
              <button
                onClick={handleNext}
                disabled={selectedSurah === surahs.length}
                aria-label="السورة التالية"
                title="السورة التالية"
                className="p-2 hover:bg-secondary disabled:opacity-50 rounded-lg"
              >
                <SkipForward className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 p-3 bg-muted rounded-lg text-sm text-muted-foreground">
              <p>{currentSurah?.name} • {currentSurah?.ayahCount} آية</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default QuranViewer;
