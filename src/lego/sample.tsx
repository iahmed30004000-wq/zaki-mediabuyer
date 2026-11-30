import { Icon } from "./icon";

/** `/dev/lego`: a task card made of the mockup's own classes (`.pg .hd .btn .cards .tc .mc .pill .avs`), to eyeball the css, the face and the icons next to the mockup. */
export function LegoSample() {
  return (
    <div className="pg">
      <div className="hd">
        <h1>المهام</h1>
        <p>7 مهام، 6 منها شغّالة</p>
      </div>
      <button type="button" className="btn full">
        <Icon n="plus" />
        مهمة جديدة
      </button>
      <div className="cards">
        <article className="tc running">
          <div className="tc-h">
            <span className="tic">
              <Icon n="moon" />
            </span>
            <div className="tc-t">
              <h3>جولة الليل للحملات</h3>
              <p>كل يوم، 00:35</p>
            </div>
            <button type="button" className="tg on" aria-label="تشغيل وإيقاف" />
          </div>
          <div className="mc">
            <i className="f-trig">
              <Icon n="alarm" />
            </i>
            <i className="f-get done">
              <Icon n="book-open" />
            </i>
            <i className="f-proc cur">
              <Icon n="calculator" />
            </i>
            <i className="f-out">
              <Icon n="lightning" />
            </i>
            <i className="f-out">
              <Icon n="megaphone" />
            </i>
          </div>
          <div className="tc-f">
            <span className="pill s-work">شغّالة هلق</span>
          </div>
        </article>
        <article className="tc waiting">
          <div className="tc-h">
            <span className="tic">
              <Icon n="film-reel" />
            </span>
            <div className="tc-t">
              <h3>جمع الفيديوهات للبنك</h3>
              <p>كل يوم، 22:50</p>
            </div>
            <button type="button" className="tg on" aria-label="تشغيل وإيقاف" />
          </div>
          <div className="tc-f">
            <span className="pill s-wait">ناطرة قرارك</span>
            <span className="pill s-ok">اشتغلت 17:16</span>
            <span className="pill s-bad">وقفت 08:14</span>
          </div>
        </article>
      </div>
    </div>
  );
}
