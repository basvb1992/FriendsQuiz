targetScope = 'resourceGroup'

@description('Name of the existing App Service (the Bicep appName of main.bicep).')
param appName string

@description('Addresses that receive the alert mails. Passed on the command line, not stored in the repository.')
param contactEmails array

@description('Region of the alert rules\' action group; the rules themselves are global.')
param location string = 'global'

var site = resourceId('Microsoft.Web/sites', appName)
var plan = resourceId('Microsoft.Web/serverfarms', '${appName}-plan')

resource app 'Microsoft.Web/sites@2024-04-01' existing = {
  name: appName
}

resource store 'Microsoft.Storage/storageAccounts@2023-05-01' existing = {
  name: 'fq${uniqueString(resourceGroup().id, appName)}'
}

resource actionGroup 'Microsoft.Insights/actionGroups@2023-01-01' = {
  name: 'roundmates-alerts'
  location: location
  properties: {
    groupShortName: 'roundmates'
    enabled: true
    emailReceivers: [for (address, index) in contactEmails: {
      name: 'owner-${index}'
      emailAddress: address
      useCommonAlertSchema: true
    }]
  }
}

// One rule per symptom, each with a window long enough to ride out the restart of a normal deployment (one to two minutes).
var rules = [
  {
    name: 'roundmates-http-5xx'
    description: 'The site answers with server errors (20 or more in 15 minutes).'
    scope: site
    metric: 'Http5xx'
    namespace: 'Microsoft.Web/sites'
    aggregation: 'Total'
    operator: 'GreaterThanOrEqual'
    threshold: 20
    window: 'PT15M'
    severity: 1
  }
  {
    name: 'roundmates-health-check'
    description: 'The App Service health check (/health) has been failing for a large part of the last 15 minutes.'
    scope: site
    metric: 'HealthCheckStatus'
    namespace: 'Microsoft.Web/sites'
    aggregation: 'Average'
    operator: 'LessThan'
    threshold: 70
    window: 'PT15M'
    severity: 0
  }
  {
    name: 'roundmates-slow-responses'
    description: 'The average response time has been above 5 seconds for 15 minutes.'
    scope: site
    metric: 'HttpResponseTime'
    namespace: 'Microsoft.Web/sites'
    aggregation: 'Average'
    operator: 'GreaterThan'
    threshold: 5
    window: 'PT15M'
    severity: 2
  }
  {
    name: 'roundmates-plan-cpu'
    description: 'The App Service plan has been above 90 percent CPU for 15 minutes; a running evening may lag.'
    scope: plan
    metric: 'CpuPercentage'
    namespace: 'Microsoft.Web/serverfarms'
    aggregation: 'Average'
    operator: 'GreaterThan'
    threshold: 90
    window: 'PT15M'
    severity: 2
  }
  {
    name: 'roundmates-plan-memory'
    description: 'The App Service plan has been above 90 percent memory for 15 minutes.'
    scope: plan
    metric: 'MemoryPercentage'
    namespace: 'Microsoft.Web/serverfarms'
    aggregation: 'Average'
    operator: 'GreaterThan'
    threshold: 90
    window: 'PT15M'
    severity: 2
  }
  {
    name: 'roundmates-storage-availability'
    description: 'Storage availability dropped below 99 percent; rooms and accounts may not load or save.'
    scope: store.id
    metric: 'Availability'
    namespace: 'Microsoft.Storage/storageAccounts'
    aggregation: 'Average'
    operator: 'LessThan'
    threshold: 99
    window: 'PT15M'
    severity: 1
  }
]

resource alerts 'Microsoft.Insights/metricAlerts@2018-03-01' = [for rule in rules: {
  name: rule.name
  location: 'global'
  properties: {
    description: rule.description
    severity: rule.severity
    enabled: true
    scopes: [rule.scope]
    evaluationFrequency: 'PT5M'
    windowSize: rule.window
    autoMitigate: true
    criteria: {
      'odata.type': 'Microsoft.Azure.Monitor.SingleResourceMultipleMetricCriteria'
      allOf: [
        {
          name: 'condition'
          criterionType: 'StaticThresholdCriterion'
          metricNamespace: rule.namespace
          metricName: rule.metric
          timeAggregation: rule.aggregation
          operator: rule.operator
          threshold: rule.threshold
          skipMetricValidation: false
        }
      ]
    }
    actions: [
      {
        actionGroupId: actionGroup.id
      }
    ]
  }
}]

output actionGroupId string = actionGroup.id
output alertNames array = [for rule in rules: rule.name]
output monitoredApp string = app.name
