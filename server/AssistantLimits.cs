using Microsoft.Extensions.Configuration;

namespace FriendsQuiz;

// Daily spending limits of the quizmaster assistant. Tokens are what the model bills; requests keep one account from hammering it.
internal sealed record AssistantLimits(int DailyRequests, long DailyTokens, int GlobalRequests, long GlobalTokens)
{
    public static AssistantLimits From(IConfiguration config) => new(
        (int)Whole(config["FRIENDSQUIZ_ASSISTANT_DAILY_LIMIT"], 30, 100_000),
        Whole(config["FRIENDSQUIZ_ASSISTANT_DAILY_TOKENS"], 400_000, 1_000_000_000),
        (int)Whole(config["FRIENDSQUIZ_ASSISTANT_GLOBAL_LIMIT"], 500, 100_000),
        Whole(config["FRIENDSQUIZ_ASSISTANT_GLOBAL_TOKENS"], 4_000_000, 10_000_000_000));

    private static long Whole(string? value, long fallback, long maximum) =>
        string.IsNullOrWhiteSpace(value) ? fallback
        : long.TryParse(value, out var limit) && limit >= 1 && limit <= maximum ? limit
        : throw new InvalidOperationException($"Assistant limits must be whole numbers from 1 to {maximum}.");
}

// One day of assistant use by one account, or by everyone (the "_total" row).
internal sealed class AssistantCounters
{
    public long Requests { get; set; }
    public long ModelCalls { get; set; }
    public long PromptTokens { get; set; }
    public long CompletionTokens { get; set; }
    public long ReasoningTokens { get; set; }
    public long LimitHits { get; set; }
    public long Failures { get; set; }
    public long Drafts { get; set; }
    public DateTimeOffset? LastUtc { get; set; }

    // Reasoning tokens are already part of the completion tokens.
    public long Tokens => PromptTokens + CompletionTokens;

    public AssistantCounters Clone() => (AssistantCounters)MemberwiseClone();

    // Returns why one more request must be refused, or null when it may proceed. "daily" and "tokens" apply to the account.
    public string? Refusal(AssistantLimits limits) =>
        Requests >= limits.DailyRequests ? "daily" : Tokens >= limits.DailyTokens ? "tokens" : null;

    public bool GloballyExhausted(AssistantLimits limits) => Requests >= limits.GlobalRequests || Tokens >= limits.GlobalTokens;

    public void Add(AssistantSpend spend, DateTimeOffset now)
    {
        ModelCalls += spend.ModelCalls;
        PromptTokens += spend.Prompt;
        CompletionTokens += spend.Completion;
        ReasoningTokens += spend.Reasoning;
        if (spend.Draft) Drafts++;
        if (spend.Failed) Failures++;
        LastUtc = now;
    }

    // "limited" once a request was refused today, "high" from 80% of either daily allowance.
    public string Status(AssistantLimits limits) =>
        LimitHits > 0 || Refusal(limits) is not null ? "limited"
        : Requests * 5 >= limits.DailyRequests * 4L || Tokens * 5 >= limits.DailyTokens * 4 ? "high"
        : "normal";
}

// What one assistant request cost: model calls and the tokens the model reported for them.
internal sealed class AssistantSpend
{
    public int ModelCalls { get; set; }
    public long Prompt { get; set; }
    public long Completion { get; set; }
    public long Reasoning { get; set; }
    public bool Draft { get; set; }
    public bool Failed { get; set; }
    public long Tokens => Prompt + Completion;
}

internal sealed record AssistantQuota(long Used, int Limit, long Tokens, long TokenLimit, DateTimeOffset ResetsUtc)
{
    public static AssistantQuota Of(AssistantCounters counters, AssistantLimits limits, DateTimeOffset now) =>
        new(counters.Requests, limits.DailyRequests, counters.Tokens, limits.DailyTokens,
            new DateTimeOffset(now.UtcDateTime.Date.AddDays(1), TimeSpan.Zero));
}
