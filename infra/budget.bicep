targetScope = 'resourceGroup'

@description('Monthly cost budget for this resource group, in the billing currency of the subscription (EUR). Azure sends alerts; it cannot stop spending by itself.')
@minValue(1)
param monthlyBudget int = 100

@description('First day of a month (yyyy-MM-01) from which the budget applies. Azure rejects dates that are not the first of a month.')
param startDate string

@description('Addresses that receive the alert mails.')
param contactEmails array

@description('Language of the alert mails.')
param locale string = 'nl-nl'

// Azure allows five notifications per budget: four actual-spend steps (50/65/80/90 percent of the budget) and one forecast.
var steps = [50, 65, 80, 90]

resource budget 'Microsoft.Consumption/budgets@2023-05-01' = {
  name: 'roundmates-monthly-cost-eur'
  properties: {
    category: 'Cost'
    amount: monthlyBudget
    timeGrain: 'Monthly'
    timePeriod: {
      startDate: startDate
    }
    notifications: {
      actual_GreaterThan_50_Percent: {
        enabled: true
        operator: 'GreaterThan'
        threshold: steps[0]
        thresholdType: 'Actual'
        contactEmails: contactEmails
        locale: locale
      }
      actual_GreaterThan_65_Percent: {
        enabled: true
        operator: 'GreaterThan'
        threshold: steps[1]
        thresholdType: 'Actual'
        contactEmails: contactEmails
        locale: locale
      }
      actual_GreaterThan_80_Percent: {
        enabled: true
        operator: 'GreaterThan'
        threshold: steps[2]
        thresholdType: 'Actual'
        contactEmails: contactEmails
        locale: locale
      }
      actual_GreaterThan_90_Percent: {
        enabled: true
        operator: 'GreaterThan'
        threshold: steps[3]
        thresholdType: 'Actual'
        contactEmails: contactEmails
        locale: locale
      }
      forecasted_GreaterThan_100_Percent: {
        enabled: true
        operator: 'GreaterThan'
        threshold: 100
        thresholdType: 'Forecasted'
        contactEmails: contactEmails
        locale: locale
      }
    }
  }
}

output budgetName string = budget.name
