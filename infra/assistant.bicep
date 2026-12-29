targetScope = 'resourceGroup'

@description('Existing Roundmates App Service with a system-assigned managed identity.')
param appName string

param location string = resourceGroup().location

@description('Chat model for the quizmaster assistant. gpt-5-mini follows multi-step edit instructions better than gpt-5-nano and is still in the cheap range.')
param modelName string = 'gpt-5-mini'
param modelVersion string = '2025-08-07'

@allowed([
  'GlobalStandard'
  'DataZoneStandard'
  'Standard'
])
@description('GlobalStandard is the cheapest. DataZoneStandard keeps processing inside the EU data zone for a small premium.')
param deploymentSku string = 'GlobalStandard'

@minValue(1)
@description('Capacity in thousands of tokens per minute. It is also a hard ceiling on spend, independent of the app limits.')
param capacity int = 100

param deploymentName string = 'assistant'

var suffix = uniqueString(resourceGroup().id, appName)
var openAiUser = subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '5e0bd9bd-7b93-4f28-af87-19fc36ad61bd')

resource app 'Microsoft.Web/sites@2024-04-01' existing = {
  name: appName
}

resource account 'Microsoft.CognitiveServices/accounts@2025-06-01' = {
  name: 'fq-ai-${suffix}'
  location: location
  kind: 'OpenAI'
  sku: {
    name: 'S0'
  }
  properties: {
    customSubDomainName: 'fq-ai-${suffix}'
    // The app signs in with its managed identity; no API key exists.
    disableLocalAuth: true
    publicNetworkAccess: 'Enabled'
  }
}

resource chat 'Microsoft.CognitiveServices/accounts/deployments@2025-06-01' = {
  parent: account
  name: deploymentName
  sku: {
    name: deploymentSku
    capacity: capacity
  }
  properties: {
    model: {
      format: 'OpenAI'
      name: modelName
      version: modelVersion
    }
    versionUpgradeOption: 'NoAutoUpgrade'
  }
}

resource access 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(account.id, app.id, openAiUser)
  scope: account
  properties: {
    principalId: app.identity.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: openAiUser
  }
}

output endpoint string = account.properties.endpoint
output deployment string = chat.name
