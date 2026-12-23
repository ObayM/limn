#include "artex.h"

#include <QHash>
#include <QRegularExpression>
#include <QSet>
#include <algorithm>

namespace limn {

namespace {

const QChar joiner(0x200D);
const QChar hairSpace(0x200A);
const QChar fatha(0x064E);
const QChar fathatan(0x064B);
const QChar rightToLeftIsolate(0x2067);
const QChar popIsolate(0x2069);

using Letters = QHash<QChar, QString>;

const Letters &letters()
{
    static const Letters map = {
        {u'x', QStringLiteral("س")}, {u'y', QStringLiteral("ص")}, {u'z', QStringLiteral("ع")}, {u't', QStringLiteral("ں")},
        {u'u', QStringLiteral("ع")}, {u'v', QStringLiteral("ع")}, {u'f', QStringLiteral("د")}, {u'g', QStringLiteral("ر")},
        {u'h', QStringLiteral("هـ")}, {u'k', QStringLiteral("ك")}, {u'a', QStringLiteral("أ")}, {u'b', QStringLiteral("ٮ")},
        {u'c', QStringLiteral("حـ")}, {u'd', QStringLiteral("ء")}, {u'e', QStringLiteral("هـ")}, {u'l', QStringLiteral("ل")},
        {u'm', QStringLiteral("م")}, {u'n', QStringLiteral("ں")}, {u'r', QStringLiteral("نق")}, {u's', QStringLiteral("ف")},
        {u'i', QStringLiteral("ت")}, {u'w', QStringLiteral("و")}, {u'A', QStringLiteral("أ")}, {u'B', QStringLiteral("ٮ")},
        {u'C', QStringLiteral("حـ")}, {u'D', QStringLiteral("ء")}, {u'E', QStringLiteral("هـ")}, {u'F', QStringLiteral("ق")},
        {u'H', QStringLiteral("ح")}, {u'K', QStringLiteral("ك")}, {u'L', QStringLiteral("ل")}, {u'M', QStringLiteral("م")},
        {u'N', QStringLiteral("ں")}, {u'O', QStringLiteral("و")}, {u'P', QStringLiteral("ل")}, {u'R', QStringLiteral("ر")},
        {u'S', QStringLiteral("ف")}, {u'V', QStringLiteral("ح")}, {u'W', QStringLiteral("و")}, {u'X', QStringLiteral("س")},
        {u'Y', QStringLiteral("ص")}, {u'Z', QStringLiteral("ع")},
    };
    return map;
}

struct Spare {
    QChar latin;
    QString others;
    QStringList letters;
};

const QList<Spare> &spares()
{
    static const QList<Spare> list = {
        {u'u', QStringLiteral("zZ"), {QStringLiteral("ل"), QStringLiteral("ى")}},
        {u'v', QStringLiteral("zZu"), {QStringLiteral("ل"), QStringLiteral("ى"), QStringLiteral("ك")}},
        {u't', QStringLiteral("nN"), {QStringLiteral("ز")}},
        {u'h', QStringLiteral("eE"), {QStringLiteral("ل"), QStringLiteral("ك")}},
        {u'g', QStringLiteral("R"), {QStringLiteral("ق")}},
        {u'H', QStringLiteral("V"), {QStringLiteral("ع"), QStringLiteral("ل")}},
    };
    return list;
}

QString joined(const QString &letters)
{
    QString out;
    for (QChar c : letters) {
        if (!out.isEmpty())
            out += joiner;
        out += c;
    }
    return out;
}

const QHash<QString, QString> &operators()
{
    static const QHash<QString, QString> map = {
        {QStringLiteral("sin"), QStringLiteral("حـا")}, {QStringLiteral("cos"), QStringLiteral("حـتا")},
        {QStringLiteral("tan"), QStringLiteral("ظا")}, {QStringLiteral("cot"), QStringLiteral("ظتا")},
        {QStringLiteral("sec"), QStringLiteral("قا")}, {QStringLiteral("csc"), QStringLiteral("قتا")},
        {QStringLiteral("log"), QStringLiteral("لو")},
    };
    return map;
}

const QHash<QString, QString> &inverses()
{
    static const QHash<QString, QString> map = {
        {QStringLiteral("arcsin"), QStringLiteral("sin")}, {QStringLiteral("arccos"), QStringLiteral("cos")},
        {QStringLiteral("arctan"), QStringLiteral("tan")},
    };
    return map;
}

const QHash<QString, QString> &words()
{
    static const QHash<QString, QString> map = {
        {QStringLiteral("mm"), QStringLiteral("مم")}, {QStringLiteral("cm"), QStringLiteral("سم")}, {QStringLiteral("m"), QStringLiteral("م")},
        {QStringLiteral("km"), QStringLiteral("كم")}, {QStringLiteral("g"), QStringLiteral("جم")}, {QStringLiteral("kg"), QStringLiteral("كجم")},
        {QStringLiteral("s"), QStringLiteral("ث")}, {QStringLiteral("sec"), QStringLiteral("ث")}, {QStringLiteral("min"), QStringLiteral("د")},
        {QStringLiteral("h"), QStringLiteral("س")}, {QStringLiteral("N"), QStringLiteral("نيوتن")}, {QStringLiteral("J"), QStringLiteral("جول")},
        {QStringLiteral("rad"), QStringLiteral("راديان")}, {QStringLiteral("if"), QStringLiteral("إذا كان")},
        {QStringLiteral("and"), QStringLiteral("و")}, {QStringLiteral("or"), QStringLiteral("أو")},
        {QStringLiteral("otherwise"), QStringLiteral("غير ذلك")},
    };
    return map;
}

const QSet<QString> latinOperators = {
    QStringLiteral("exp"), QStringLiteral("sinh"),
    QStringLiteral("cosh"), QStringLiteral("tanh"), QStringLiteral("coth"), QStringLiteral("deg"), QStringLiteral("dim"),
    QStringLiteral("arg"), QStringLiteral("ker"), QStringLiteral("lg"), QStringLiteral("hom"),
};
const QSet<QString> latinLimitOperators = {
    QStringLiteral("max"), QStringLiteral("min"), QStringLiteral("sup"), QStringLiteral("inf"), QStringLiteral("det"),
    QStringLiteral("gcd"), QStringLiteral("Pr"), QStringLiteral("liminf"), QStringLiteral("limsup"),
};
const QSet<QString> textCommands = {
    QStringLiteral("text"), QStringLiteral("textrm"), QStringLiteral("textbf"), QStringLiteral("textit"),
    QStringLiteral("textsf"), QStringLiteral("texttt"), QStringLiteral("textnormal"), QStringLiteral("textup"), QStringLiteral("mbox"),
};
const QSet<QString> rawArgCommands = {
    QStringLiteral("end"), QStringLiteral("color"), QStringLiteral("textcolor"), QStringLiteral("colorbox"), QStringLiteral("hspace"),
    QStringLiteral("vspace"), QStringLiteral("label"), QStringLiteral("tag"), QStringLiteral("ce"),
};
const QSet<QString> dimensionCommands = {
    QStringLiteral("kern"), QStringLiteral("mkern"), QStringLiteral("hskip"), QStringLiteral("mskip"),
};
const QHash<QString, int> argumentCommands = {
    {QStringLiteral("frac"), 2}, {QStringLiteral("dfrac"), 2}, {QStringLiteral("tfrac"), 2}, {QStringLiteral("cfrac"), 2},
    {QStringLiteral("sqrt"), 1}, {QStringLiteral("boxed"), 1},
};
const QSet<QString> spacedCommands = {
    QStringLiteral("therefore"), QStringLiteral("because"), QStringLiteral("angle"), QStringLiteral("triangle"),
};
const QSet<QString> vectorCommands = {
    QStringLiteral("vec"), QStringLiteral("overrightarrow"),
};
const QSet<QString> lineCommands = {
    QStringLiteral("overline"), QStringLiteral("underline"), QStringLiteral("overleftarrow"), QStringLiteral("overleftrightarrow"),
};

bool isLatin(QChar c)
{
    return (c >= u'a' && c <= u'z') || (c >= u'A' && c <= u'Z');
}

bool isArabic(QChar c)
{
    return c.script() == QChar::Script_Arabic;
}

QString joinedLetters(const QString &text)
{
    QString out;
    for (qsizetype i = 0; i < text.size(); i++) {
        if (i > 0 && isLatin(text[i - 1]) && isLatin(text[i]))
            out += joiner;
        out += text[i];
    }
    return out;
}

QString bookNumber(const QString &number)
{
    QString out;
    for (QChar c : number)
        out += c == u'.' || c == QChar(0x066B) ? QChar(0x066B) : c.isDigit() ? QChar(0x0660 + c.digitValue()) : c;
    return joined(out);
}

QString bookNumbers(const QString &text)
{
    static const QRegularExpression number(QStringLiteral(R"(\d+(?:\.\d+)?)"));
    QString out;
    qsizetype from = 0;
    for (const QRegularExpressionMatch &match : number.globalMatch(text)) {
        out += text.mid(from, match.capturedStart() - from) + bookNumber(match.captured());
        from = match.capturedEnd();
    }
    return out + text.mid(from);
}

// Every word is one shaped run, and the words sit in the row in reading order.
QString joinedWords(const QString &text)
{
    static const QRegularExpression word(QStringLiteral(R"([^\s\\${}^_]+)"));
    QString out;
    qsizetype from = 0;
    for (const QRegularExpressionMatch &match : word.globalMatch(text)) {
        out += text.mid(from, match.capturedStart() - from) + joined(bookNumbers(match.captured()).remove(joiner));
        from = match.capturedEnd();
    }
    return out + text.mid(from);
}

QString bookWords(const QString &text)
{
    static const QRegularExpression word(QStringLiteral("[A-Za-z]+"));
    if (text.contains(u'\\') || std::any_of(text.begin(), text.end(), isArabic))
        return text;
    QString out;
    qsizetype from = 0;
    for (const QRegularExpressionMatch &match : word.globalMatch(text)) {
        const QString found = words().value(match.captured());
        if (found.isEmpty())
            return text;
        out += text.mid(from, match.capturedStart() - from) + found;
        from = match.capturedEnd();
    }
    return out + text.mid(from);
}

QString joinedText(const QString &text)
{
    const QString words = bookWords(text);
    if (std::any_of(words.begin(), words.end(), isArabic))
        return joinedWords(words);
    static const QRegularExpression markup(QStringLiteral(R"([\\${}^_])"));
    if (words.contains(markup))
        return joinedLetters(words);
    return joined(bookNumbers(QString(words).replace(u' ', QChar(0x00A0))).remove(joiner));
}

class Mapper {
public:
    Mapper(const QString &tex, const Letters &book)
        : s(tex)
        , book(book)
    {
    }

    QString run()
    {
        return group(s.size());
    }

private:
    QString group(qsizetype end)
    {
        static const QString afterDigits = QStringLiteral("\\hspace{0.08em}");
        static const QString afterLetter = QStringLiteral("\\hspace{0.14em}");
        static const QString afterScript = QStringLiteral("\\hspace{0.16em}");
        QString out;
        QString gap;
        while (i < end) {
            const QChar c = s[i];
            if (c == u'\\') {
                if (!out.isEmpty() && functionAhead())
                    out += QStringLiteral("\\,");
                out += command();
            } else if (c == u'{') {
                const qsizetype close = matching(i);
                const bool raised = out.endsWith(u'^');
                const bool script = raised || out.endsWith(u'_');
                const bool leading = out.endsWith(QStringLiteral("{}^"));
                i++;
                scripts += script;
                out += u'{' + (raised && !leading && i < close && isLatin(s[i]) ? afterLetter : QString()) + group(close) + u'}';
                scripts -= script;
                i = close + 1;
                gap = script && !leading ? afterScript : QString();
                continue;
            } else if (scripts > 0 && (c == u'+' || c == u'-' || c == u'=')) {
                out += out.isEmpty() ? QString(c) : QStringLiteral("\\hspace{0.12em}%1\\hspace{0.12em}").arg(c);
                i++;
            } else if (c.isSpace()) {
                out += c;
                i++;
                continue;
            } else if (isLatin(c)) {
                const bool raised = out.endsWith(u'^');
                const bool script = raised || out.endsWith(u'_');
                const bool leading = out.endsWith(QStringLiteral("{}^"));
                out += script ? u'{' + (raised && !leading ? afterLetter : QString()) + letter() + u'}' : gap + letter();
                gap = leading ? QString() : script ? afterScript : afterLetter;
                continue;
            } else if (c.isDigit()) {
                out += number();
                gap = afterDigits;
                continue;
            } else if (c == u'^' || c == u'_') {
                out += c;
                i++;
                skipSpaces();
                if (i < end && s[i].isDigit()) {
                    out += u'{' + bookNumber(s[i++]) + u'}';
                    gap = afterScript;
                }
                continue;
            } else if (c == u',' || c == u'،') {
                out += QStringLiteral("\\,\\mathpunct{\\raisebox{0.14em}{\\text{،}}}\\,");
                i++;
            } else if (isArabic(c)) {
                out += arabicRun();
            } else {
                out += c;
                i++;
            }
            gap.clear();
        }
        return out;
    }

    bool functionAhead() const
    {
        static const QRegularExpression name(QStringLiteral(R"(\G\\(?:arc)?(?:sin|cos|tan|cot|sec|csc|log|ln)(?![A-Za-z]))"));
        return name.match(s, i).hasMatch();
    }

    QString number()
    {
        static const QRegularExpression angle(QStringLiteral(R"(\G(\d+)\s*(\^\s*(?:\{\s*\\circ\s*\}|\\circ))(?:\\[,;:\s]|\s|~)*(\d+)\s*(?:'|\^\{?\\prime\}?)(?!')(?:\\[,;:\s]|\s|~)*(?:(\d+(?:\.\d+)?)\s*(?:''|\^\{\\prime\\prime\}))?)"));
        static const QRegularExpression pattern(QStringLiteral(R"(\G[0-9٠-٩]+(?:\{,\}[0-9]{3})*(?:[.٫][0-9٠-٩]+)?)"));
        if (const QRegularExpressionMatch match = angle.match(s, i); match.hasMatch()) {
            i = match.capturedEnd();
            const QString seconds = match.hasCaptured(4) ? u'{' + bookNumber(match.captured(4)) + QStringLiteral("}^{″}\\;") : QString();
            return seconds + u'{' + bookNumber(match.captured(3)) + QStringLiteral("}^{′}\\;{") + bookNumber(match.captured(1)) + u'}' + match.captured(2);
        }
        const QRegularExpressionMatch match = pattern.match(s, i);
        i = match.capturedEnd();
        const QString digits = match.captured().replace(QStringLiteral("{,}"), QStringLiteral("٬"));
        return u'{' + bookNumber(digits) + u'}';
    }

    QString arabicRun()
    {
        static const QHash<QString, QString> shapes = {
            {QStringLiteral("ب"), QStringLiteral("ٮ")}, {QStringLiteral("ن"), QStringLiteral("ں")}, {QStringLiteral("ج"), QStringLiteral("حـ")},
            {QStringLiteral("جـ"), QStringLiteral("حـ")}, {QStringLiteral("ح"), QStringLiteral("ح")}, {QStringLiteral("جا"), QStringLiteral("حـا")},
            {QStringLiteral("جتا"), QStringLiteral("حـتا")},
        };
        const qsizetype start = i;
        while (i < s.size() && (isArabic(s[i]) || s[i] == joiner || s[i].isMark() || s[i] == u'ـ'))
            i++;
        const QString run = s.mid(start, i - start).remove(joiner);
        return u'{' + joined(shapes.value(run, run) + strokes()) + u'}';
    }

    QString letter()
    {
        const QChar c = s[i++];
        const QString found = book.value(c);
        return found.isEmpty() ? QString(c) : u'{' + joined(found + strokes()) + u'}';
    }

    QString strokes()
    {
        static const QRegularExpression pattern(QStringLiteral(R"(\G(?:'+|\^\{?\s*(?:\\prime\s*)+\}?))"));
        const QRegularExpressionMatch match = pattern.match(s, i);
        if (!match.hasMatch())
            return {};
        const qsizetype count = match.captured().count(u'\'') + match.captured().count(QStringLiteral("prime"));
        if (count > 3)
            return {};
        i = match.capturedEnd();
        return count == 1 ? QString(fatha) : count == 2 ? QString(fathatan) : QString(fathatan) + fatha;
    }

    QString command()
    {
        const qsizetype start = i++;
        if (i >= s.size())
            return QStringLiteral("\\");
        if (s[i] == u'\\') {
            i++;
            return QStringLiteral("\\\\") + optionalArg();
        }
        if (s[i] == u'%') {
            i++;
            return QStringLiteral("{٪}");
        }
        if (!isLatin(s[i]))
            return s.mid(start, ++i - start);
        while (i < s.size() && isLatin(s[i]))
            i++;
        const QString name = s.mid(start + 1, i - start - 1);
        const bool star = i < s.size() && s[i] == u'*';
        if (star)
            i++;
        if (const auto found = operators().constFind(name); found != operators().cend())
            return QStringLiteral("\\operatorname{%1}").arg(joined(*found));
        if (const auto found = inverses().constFind(name); found != inverses().cend())
            return QStringLiteral("\\operatorname{%1}^{-{١}}").arg(joined(operators().value(*found)));
        if (name == QStringLiteral("ln"))
            return QStringLiteral("\\operatorname{%1}_{%2}").arg(joined(QStringLiteral("لو")), joined(QStringLiteral("هـ")));
        if (name == QStringLiteral("lim"))
            return limitOperator(joined(QStringLiteral("نهـا"))) + QStringLiteral("\\limits");
        if (latinOperators.contains(name))
            return QStringLiteral("\\operatorname{%1}").arg(joinedLetters(name));
        if (latinLimitOperators.contains(name))
            return limitOperator(joinedLetters(name));
        if (name == QStringLiteral("mathbb"))
            return blackboard(innerArg());
        if (name == QStringLiteral("hat"))
            return hat(innerArg());
        if (name.endsWith(QStringLiteral("binom")))
            return chosen();
        if (const auto count = argumentCommands.constFind(name); count != argumentCommands.cend())
            return withArguments(name, *count);
        if (name == QStringLiteral("operatorname")) {
            const QString inner = joinedText(innerArg());
            return star ? limitOperator(inner) : QStringLiteral("\\operatorname{%1}").arg(inner);
        }
        if (name == QStringLiteral("mathrm"))
            return roman(innerArg());
        if (textCommands.contains(name))
            return written(name, innerArg());
        if (name == QStringLiteral("begin")) {
            const QString environment = rawArg();
            const bool columns = environment.contains(QStringLiteral("array")) || environment.contains(QStringLiteral("tabular"));
            return QStringLiteral("\\begin") + environment + (columns ? rawArg() : QString());
        }
        if (name == QStringLiteral("rule"))
            return QStringLiteral("\\rule") + rawArg() + rawArg();
        if (rawArgCommands.contains(name))
            return u'\\' + name + (star ? QStringLiteral("*") : QString()) + rawArg();
        if (dimensionCommands.contains(name))
            return u'\\' + name + dimension();
        if (vectorCommands.contains(name))
            return QStringLiteral("\\halfarrow{%1}").arg(Mapper(innerArg(), book).run());
        if (name == QStringLiteral("bar"))
            return QStringLiteral("\\overline{%1}").arg(Mapper(innerArg(), book).run());
        if (lineCommands.contains(name))
            return QStringLiteral("\\%1{%2}").arg(name, Mapper(innerArg(), book).run());
        return s.mid(start, i - start) + (spacedCommands.contains(name) ? QStringLiteral("\\,") : QString());
    }

    QString withArguments(const QString &name, int count)
    {
        QString out = u'\\' + name;
        if (const QString option = optionalArg(); !option.isEmpty())
            out += u'[' + Mapper(option.mid(1, option.size() - 2), book).run() + u']';
        for (int k = 0; k < count; k++)
            out += u'{' + Mapper(innerArg(), book).run() + u'}';
        return out;
    }

    QString chosen()
    {
        const QString from = Mapper(innerArg(), book).run();
        const QString taken = Mapper(innerArg(), book).run();
        return QStringLiteral("{}^{%1}{ق}_{%2}").arg(from, taken);
    }

    static QString written(const QString &name, const QString &inner)
    {
        const bool unit = bookWords(inner) != inner && !inner.startsWith(u' ');
        return (unit ? QStringLiteral("\\;") : QString()) + QStringLiteral("\\%1{%2}").arg(name, joinedText(inner));
    }

    QString roman(const QString &inner) const
    {
        const QString trimmed = inner.trimmed();
        if (trimmed != QStringLiteral("d") && bookWords(trimmed) != trimmed && trimmed.contains(QRegularExpression(QStringLiteral("[a-z]"))))
            return written(QStringLiteral("text"), trimmed);
        return QStringLiteral("{%1}").arg(Mapper(inner, book).run());
    }

    static QString limitOperator(const QString &name)
    {
        return QStringLiteral("\\mathop{\\mathrm{%1}}").arg(name);
    }

    static QString blackboard(const QString &inner)
    {
        static const QHash<QString, QString> map = {
            {QStringLiteral("R"), QStringLiteral("ح")}, {QStringLiteral("Z"), QStringLiteral("ص")}, {QStringLiteral("N"), QStringLiteral("ط")},
            {QStringLiteral("Q"), QStringLiteral("ن")}, {QStringLiteral("C"), QStringLiteral("ك")},
        };
        const QString trimmed = inner.trimmed();
        return map.contains(trimmed) ? u'{' + map.value(trimmed) + u'}' : QStringLiteral("\\mathbb{%1}").arg(inner);
    }

    QString hat(const QString &inner) const
    {
        static const QHash<QChar, QString> unitVectors = {
            {u'i', QStringLiteral("س")}, {u'j', QStringLiteral("ص")}, {u'k', QStringLiteral("ع")},
        };
        static const QRegularExpression dotless(QStringLiteral(R"(^\\([ij])math$)"));
        QString trimmed = inner.trimmed();
        if (const auto match = dotless.match(trimmed); match.hasMatch())
            trimmed = match.captured(1);
        if (trimmed.size() == 1 && isLatin(trimmed[0]))
            return QStringLiteral("\\halfarrow{%1}").arg(unitVectors.value(trimmed[0], QStringLiteral("ى")));
        return QStringLiteral("\\hat{%1}").arg(Mapper(inner, book).run());
    }

    void skipSpaces()
    {
        while (i < s.size() && s[i].isSpace())
            i++;
    }

    qsizetype matching(qsizetype open) const
    {
        int depth = 0;
        for (qsizetype j = open; j < s.size(); j++) {
            if (s[j] == u'\\') {
                j++;
            } else if (s[j] == u'{') {
                depth++;
            } else if (s[j] == u'}' && --depth == 0) {
                return j;
            }
        }
        return s.size();
    }

    qsizetype argEnd()
    {
        skipSpaces();
        if (i >= s.size())
            return i;
        if (s[i] == u'{')
            return std::min(matching(i) + 1, s.size());
        if (s[i] != u'\\')
            return i + 1;
        qsizetype j = i + 1;
        while (j < s.size() && isLatin(s[j]))
            j++;
        return j == i + 1 ? std::min(j + 1, s.size()) : j;
    }

    QString rawArg()
    {
        const qsizetype start = i;
        i = argEnd();
        return s.mid(start, i - start);
    }

    QString optionalArg()
    {
        const qsizetype close = i < s.size() && s[i] == u'[' ? s.indexOf(u']', i) : -1;
        if (close < 0)
            return {};
        const QString out = s.mid(i, close + 1 - i);
        i = close + 1;
        return out;
    }

    QString innerArg()
    {
        skipSpaces();
        const bool braced = i < s.size() && s[i] == u'{';
        const QString raw = rawArg();
        return braced ? raw.mid(1, raw.size() - (raw.endsWith(u'}') ? 2 : 1)) : raw;
    }

    QString dimension()
    {
        static const QRegularExpression size(QStringLiteral(R"(^\s*[-+]?[\d.]+\s*[a-z]{2})"));
        const QRegularExpressionMatch match = size.matchView(QStringView(s).mid(i));
        if (!match.hasMatch())
            return rawArg();
        i += match.capturedLength();
        return match.captured();
    }

    const QString s;
    const Letters &book;
    qsizetype i = 0;
    int scripts = 0;
};

Letters bookLetters(const QString &tex)
{
    static const QRegularExpression names(QStringLiteral(R"(\\(?:begin|end|color|textcolor|operatorname\*?|text[a-z]*|mbox|ce)\s*\{[^{}]*\}|\\[A-Za-z]+)"));
    static const QRegularExpression counting(QStringLiteral(R"(\\[dt]?binom|\^\s*(\{[^{}]*\}|\w)\s*(?:\\mathrm)?\s*\{?[CP]\}?_|(?<![A-Za-z\\])T_\{?[rk\d])"));
    static const QRegularExpression ranked(QStringLiteral(R"(\\sum|\\prod|_\{?r)"));
    static const QRegularExpression indexed(QStringLiteral(R"(\\sum|\\prod|_\{?i|\\mathbf\{?i(?![a-z]))"));
    static const QRegularExpression polar(QStringLiteral(R"((?<![A-Za-z\\])r(?:_\{?\w\}?)?(?:\^\{?\w\}?)?\s*(?:\\left)?\s*(?:[(\[]\s*\\cos|e\^\{?[^}]*i)|\|z)"));
    static const QRegularExpression series(QStringLiteral(R"((?<![A-Za-z\\])S_)"));
    Letters book = letters();
    if (tex.contains(counting)) {
        book.insert(u'C', QStringLiteral("ق"));
        book.insert(u'P', QStringLiteral("ل"));
        book.insert(u'T', QStringLiteral("ح"));
        book.insert(u'r', QStringLiteral("ر"));
    } else if (tex.contains(polar)) {
        book.insert(u'r', QStringLiteral("ل"));
    } else if (tex.contains(ranked)) {
        book.insert(u'r', QStringLiteral("ر"));
    }
    if (tex.contains(series))
        book.insert(u'S', QStringLiteral("حـ"));

    const QString bare = QString(tex).remove(names);
    if (tex.contains(indexed))
        book.insert(u'i', bare.contains(u'r') ? QStringLiteral("ك") : QStringLiteral("ر"));
    for (const Spare &spare : spares()) {
        if (!bare.contains(spare.latin) || std::none_of(spare.others.begin(), spare.others.end(), [&](QChar c) { return bare.contains(c); }))
            continue;
        QSet<QString> used;
        for (auto it = book.cbegin(); it != book.cend(); ++it)
            if (it.key() != spare.latin && bare.contains(it.key()))
                used.insert(it.value());
        const auto open = std::find_if(spare.letters.begin(), spare.letters.end(), [&](const QString &letter) { return !used.contains(letter); });
        if (open != spare.letters.end())
            book.insert(spare.latin, *open);
    }
    const auto clashes = [&](QChar small) {
        const QString arabic = book.value(small);
        return !arabic.isEmpty() && arabic == book.value(small.toUpper()) && bare.contains(small) && bare.contains(small.toUpper());
    };
    const QString sides = QStringLiteral("abc");
    const bool sidesMarked = std::any_of(sides.begin(), sides.end(), clashes);
    for (QChar small = u'a'; small <= u'z'; small = QChar(small.unicode() + 1))
        if (clashes(small) || (sidesMarked && sides.contains(small)))
            book.insert(small, book.value(small) + fatha);
    return book;
}

QString isolatedNumbers(const QString &text)
{
    static const QRegularExpression number(QStringLiteral(R"([-−]?\d+(?:\.\d+)?)"));
    QString out;
    qsizetype from = 0;
    for (const QRegularExpressionMatch &match : number.globalMatch(text)) {
        out += text.mid(from, match.capturedStart() - from);
        out += rightToLeftIsolate + match.captured().replace(u'-', QChar(0x2212)) + popIsolate;
        from = match.capturedEnd();
    }
    return out + text.mid(from);
}

QString unitAfterNumber(const QString &text, const QRegularExpressionMatch &match)
{
    static const QRegularExpression measured(QStringLiteral(R"(\d\s?(?:[A-Za-z]{1,2}[/·])?$)"));
    static const QHash<QString, QString> electric = {
        {QStringLiteral("V"), QStringLiteral("فولت")}, {QStringLiteral("A"), QStringLiteral("أمبير")}, {QStringLiteral("W"), QStringLiteral("واط")},
    };
    const QString before = text.first(match.capturedStart());
    if (!before.contains(measured) || (match.capturedLength() == 1 && before.back().isDigit()))
        return {};
    const QString unit = match.captured();
    return words().value(unit, electric.value(unit));
}

QString mappedLetters(const QString &text, const QRegularExpression &pattern)
{
    QString out;
    qsizetype from = 0;
    for (const QRegularExpressionMatch &match : pattern.globalMatch(text)) {
        out += text.mid(from, match.capturedStart() - from);
        const QStringView run = match.capturedView();
        if (const QString unit = unitAfterNumber(text, match); !unit.isEmpty()) {
            out += unit;
            from = match.capturedEnd();
            continue;
        }
        const bool word = std::count_if(run.begin(), run.end(), isLatin) > 2
                          && std::any_of(run.begin(), run.end(), [](QChar c) { return isLatin(c) && !letters().contains(c); });
        for (qsizetype k = 0; k < run.size(); k++) {
            if (!word && k > 0 && isLatin(run[k - 1]) && isLatin(run[k]))
                out += hairSpace;
            out += word ? QString(run[k]) : letters().value(run[k], QString(run[k]));
        }
        from = match.capturedEnd();
    }
    return out + text.mid(from);
}

QString markedPrimes(QString text)
{
    static const QRegularExpression twice(QStringLiteral(R"(([\x{0621}-\x{066F}\x{06BA}])(?:['′]{2}|″))"));
    static const QRegularExpression once(QStringLiteral(R"(([\x{0621}-\x{066F}\x{06BA}])['′])"));
    return text.replace(twice, QStringLiteral("\\1") + fathatan).replace(once, QStringLiteral("\\1") + fatha);
}

}

QString bookNames(const QString &maths)
{
    QStringList names;
    const Letters book = bookLetters(maths);
    for (auto it = book.cbegin(); it != book.cend(); ++it)
        if (letters().value(it.key()) != it.value())
            names.append(it.key() + it.value());
    names.sort();
    return names.join(u';');
}

QString arabicTex(const QString &tex, const QString &names)
{
    Letters book = names.isEmpty() ? bookLetters(tex) : letters();
    for (const QString &name : names.split(u';', Qt::SkipEmptyParts))
        book.insert(name.front(), name.sliced(1));
    return Mapper(tex, book).run();
}

QString sceneTex(const QString &text)
{
    static const QRegularExpression maths(QStringLiteral(R"(^[A-Za-z0-9\s().,+\-−=′'/[\]|°×·*^_<>≤≥≠≈%²³¹⁰⁴-⁹⁻₀-₉\x{0370}-\x{03ff}]+$)"));
    static const QRegularExpression named(QStringLiteral(R"([A-Za-z=°\x{0370}-\x{03ff}])"));
    static const QRegularExpression word(QStringLiteral("[A-Za-z]+"));
    static const QRegularExpression raised(QStringLiteral("[⁻²³¹⁰⁴-⁹]+"));
    static const QRegularExpression lowered(QStringLiteral("[₀-₉]+"));
    static const QRegularExpression script(QStringLiteral(R"(([\^_])(?:\(([^()]*)\)|(-?\d+)))"));
    static const QRegularExpression celsius(QStringLiteral(R"(°\s*C(?![A-Za-z]))"));
    static const std::pair<QString, QString> signs[] = {
        {QStringLiteral("−"), QStringLiteral("-")}, {QStringLiteral("′"), QStringLiteral("'")}, {QStringLiteral("%"), QStringLiteral("\\%")},
        {QStringLiteral("°"), QStringLiteral("^{\\circ}")}, {QStringLiteral("×"), QStringLiteral("\\times ")}, {QStringLiteral("·"), QStringLiteral("\\cdot ")},
        {QStringLiteral("*"), QStringLiteral("\\cdot ")}, {QStringLiteral("≤"), QStringLiteral("\\le ")}, {QStringLiteral("≥"), QStringLiteral("\\ge ")},
        {QStringLiteral("≠"), QStringLiteral("\\ne ")}, {QStringLiteral("≈"), QStringLiteral("\\approx ")},
    };
    if (!maths.match(text).hasMatch() || !text.contains(named))
        return {};
    QString out;
    qsizetype from = 0;
    for (const QRegularExpressionMatch &match : word.globalMatch(text)) {
        const QString found = match.captured();
        const QString unit = unitAfterNumber(text, match);
        const bool function = operators().contains(found) || inverses().contains(found) || found == u"ln";
        const bool product = found.size() == 1 || found == found.toUpper() || (found.size() == 2 && text.contains(u'='));
        if (unit.isEmpty() && !function && !product)
            return {};
        out += text.mid(from, match.capturedStart() - from);
        out += !unit.isEmpty() ? QStringLiteral("\\,\\text{%1}").arg(unit) : function ? QStringLiteral("\\%1 ").arg(found) : found;
        from = match.capturedEnd();
    }
    out += text.mid(from);
    out.replace(celsius, QStringLiteral("°\\text{م}"));
    const auto plainDigits = [&out](const QRegularExpression &run, const QString &mark) {
        for (QRegularExpressionMatch match = run.match(out); match.hasMatch(); match = run.match(out))
            out.replace(match.capturedStart(), match.capturedLength(), mark + u'{' + match.captured().normalized(QString::NormalizationForm_KC).replace(QChar(0x2212), u'-') + u'}');
    };
    plainDigits(raised, QStringLiteral("^"));
    plainDigits(lowered, QStringLiteral("_"));
    out.replace(script, QStringLiteral("\\1{\\2\\3}"));
    for (const auto &[sign, command] : signs)
        out.replace(sign, command);
    return out;
}

QString arabicSceneText(const QString &text)
{
    static const QRegularExpression latin(QStringLiteral("[A-Za-z]"));
    static const QRegularExpression digit(QStringLiteral(R"(\d)"));
    static const QRegularExpression mathish(QStringLiteral(R"(^[A-Za-z0-9\s().,+\-−=′'/[\]|°×·\x{0370}-\x{03ff}]+$)"));
    static const QRegularExpression name(QStringLiteral(R"((?<![A-Za-z\d])(?<![A-Za-z]{2}-)(?:[A-Z]+\d*|\d*[A-Za-z]\d*)(?![A-Za-z\d])(?!-[A-Za-z]{2}))"));
    static const QRegularExpression word(QStringLiteral("[A-Za-z]+"));
    static const QRegularExpression unit(QStringLiteral(R"((?<=\d|\d )(?:mm|cm|km|kg|m|g|N|J)(?![A-Za-z\d/]))"));
    if (!text.contains(digit) && !text.contains(latin))
        return text;
    if (std::any_of(text.begin(), text.end(), isArabic)) {
        QString measured = text;
        for (QRegularExpressionMatch match = unit.match(measured); match.hasMatch(); match = unit.match(measured, match.capturedStart()))
            measured.replace(match.capturedStart(), match.capturedLength(), words().value(match.captured()));
        const QString out = isolatedNumbers(markedPrimes(mappedLetters(measured, name)));
        return out == text ? text : rightToLeftIsolate + out + popIsolate;
    }
    if (!mathish.match(text).hasMatch())
        return text;
    for (const QRegularExpressionMatch &match : word.globalMatch(text)) {
        const QString w = match.captured();
        if (w.size() > 1 && w != w.toUpper() && unitAfterNumber(text, match).isEmpty())
            return text;
    }
    QString out = markedPrimes(mappedLetters(text, word));
    out.replace(u',', QChar(0x060C));
    return rightToLeftIsolate + isolatedNumbers(out) + popIsolate;
}

}
